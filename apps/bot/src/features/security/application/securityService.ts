import type { Prisma, PrismaClient } from '@sirubot/prisma';
import { MemoryCache } from '@sirubot/utils';
import { openJson, resolvePrivateDataKeys, sealJson } from '@sirubot/utils/privateData';
import {
	inviteCodes,
	mergeSecurityMessages,
	readSecuritySettings,
	SECURITY_EVIDENCE_DAYS,
	securityProblem,
	SPAM_LIMITS,
	SPAM_WINDOW_MS,
	TRAP_SWEEP_MS,
	type SecurityAction,
	type SecurityMessage,
	type SecurityPatch,
	type SecuritySettings,
	type SecurityStatus
} from '@sirubot/utils/security';
import type { MessageCreateOptions } from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';

const SETTINGS_TTL_MS = 60_000;
/** Messages sent in the same moment can arrive just after the first sweep. */
const LATE_MESSAGES_MS = 1_500;
const ALERT_COOLDOWN_MS = 60_000;
const DM_TIMEOUT_MS = 3_000;
const EVIDENCE_MAX_MESSAGES = 50;
const INVITE_LOOKUP_MAX = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SecurityKind = 'spam' | 'trap';
export type SecurityPermission = 'manageMessages' | 'timeout' | 'kick' | 'ban' | 'manageChannels' | 'manageRoles';

export interface SecurityMessageIn {
	guildId: string;
	channelId: string;
	parentChannelId: string | null;
	messageId: string;
	userId: string;
	userName: string;
	content: string;
	sentAt: number;
	/** Members who manage the server are never caught. Asked only when a rule is about to act. */
	isTrusted: () => Promise<boolean>;
}

export interface DeletedMessage {
	messageId: string;
	channelId: string;
	content: string;
}

export type Evidence = Omit<DeletedMessage, 'messageId'>;

export interface SecurityDiscordPort {
	guildName(guildId: string): string;
	guild(guildId: string): { banner: string | null; splash: string | null };
	/** Deletes what the member wrote since then, in every channel. */
	sweep(guildId: string, userId: string, since: number): Promise<DeletedMessage[]>;
	deleteMessage(channelId: string, messageId: string): Promise<void>;
	canPunish(guildId: string, userId: string, action: SecurityAction): Promise<boolean>;
	punish(guildId: string, userId: string, action: SecurityAction, kind: SecurityKind): Promise<boolean>;
	/** Returns a function that takes the DM back, or null when it could not be sent. */
	dm(userId: string, payload: MessageCreateOptions): Promise<(() => Promise<void>) | null>;
	send(guildId: string, channelId: string, payload: MessageCreateOptions): Promise<string | null>;
	edit(guildId: string, channelId: string, messageId: string, payload: MessageCreateOptions): Promise<'ok' | 'gone' | 'failed'>;
	remove(guildId: string, channelId: string, messageId: string): Promise<void>;
	/** `undefined` when Discord did not answer, `null` for an invite that leads nowhere. */
	inviteGuildId(guildId: string, code: string): Promise<string | null | undefined>;
	/** Why the channel cannot be the trap, in Korean, or null when it can. */
	trapChannelProblem(guildId: string, channelId: string): Promise<string | null>;
	/** Why the bot cannot post in the channel, in Korean. */
	postProblem(guildId: string, channelId: string): Promise<string | null>;
	/** Why members cannot be given the role, in Korean. */
	roleProblem(guildId: string, roleId: string): Promise<string | null>;
	createTrapChannel(guildId: string): Promise<string>;
	deleteChannel(guildId: string, channelId: string): Promise<void>;
	permissionStatus(guildId: string, needed: readonly SecurityPermission[]): SecurityStatus;
}

export interface SecurityAlert {
	kind: SecurityKind;
	guildName: string;
	userId: string;
	userName: string;
	channelId: string;
	/** For spam, messages in the burst; for the trap, messages deleted. */
	count: number;
	action: SecurityAction;
	punished: boolean;
	incidentId: string;
	message: SecurityMessage | undefined;
}

export interface SecurityMessagePort {
	alert(alert: SecurityAlert): MessageCreateOptions;
	dm(input: {
		kind: SecurityKind;
		guildName: string;
		userName: string;
		action: SecurityAction;
		message: SecurityMessage | undefined;
	}): MessageCreateOptions;
	gate(input: { guildName: string; roleId: string; message: SecurityMessage | undefined }): MessageCreateOptions;
	trapWarning(input: { guildName: string; action: SecuritySettings['trapAction']; message: SecurityMessage | undefined }): MessageCreateOptions;
}

export interface SecurityServiceDeps {
	db: Pick<PrismaClient, 'guild' | 'securitySettings' | 'securityIncident'>;
	logger: AppLogger;
	discord: SecurityDiscordPort;
	messages: SecurityMessagePort;
	/** True when the dashboard has no Turnstile keys, so only the image can be used. */
	turnstileMissing: () => Promise<boolean>;
	recordUsage?: (guildId: string) => void;
	wait?: (ms: number) => Promise<void>;
}

export class SecurityPermissionError extends AppError {
	public constructor(public readonly status: SecurityStatus) {
		super('forbidden', `시루에게 권한이 더 필요해요: ${status.missingPermissions.join(', ')}`, { code: 'bot_permissions' });
	}
}

const PUNISH_PERMISSION: Record<SecurityAction, SecurityPermission> = {
	delete: 'manageMessages',
	timeout: 'timeout',
	kick: 'kick',
	ban: 'ban'
};

export function neededPermissions(settings: SecuritySettings): SecurityPermission[] {
	const needed = new Set<SecurityPermission>();
	if (settings.inviteFilter || settings.spamLevel !== 'off' || settings.trapChannelId) needed.add('manageMessages');
	if (settings.spamLevel !== 'off') needed.add(PUNISH_PERMISSION[settings.spamAction]);
	if (settings.trapChannelId) needed.add(PUNISH_PERMISSION[settings.trapAction]);
	if (settings.gateChannelId) needed.add('manageRoles');
	return [...needed];
}

/** Only the features being changed count, so one that lacks a permission never blocks another, and turning off is always possible. */
const permissionsToChange = (fields: Omit<SecurityPatch, 'messages'>, next: SecuritySettings): SecurityPermission[] =>
	neededPermissions({
		...next,
		spamLevel: fields.spamLevel || fields.spamAction ? next.spamLevel : 'off',
		inviteFilter: fields.inviteFilter === true,
		trapChannelId: fields.trapAction ? next.trapChannelId : null,
		gateChannelId: null
	});

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class SecurityService implements Stoppable {
	public readonly name = '서버 보안';
	private readonly settings = new MemoryCache<string, SecuritySettings>({ ttl: SETTINGS_TTL_MS, maxSize: 1_000 });
	private readonly bursts = new MemoryCache<string, number[]>({ ttl: SPAM_WINDOW_MS, maxSize: 20_000 });
	private readonly alerted = new MemoryCache<string, true>({ ttl: ALERT_COOLDOWN_MS, maxSize: 5_000 });
	private readonly invites = new MemoryCache<string, string | null>({ ttl: 10 * 60_000, maxSize: 2_000 });
	private readonly handling = new Map<string, Promise<void>>();
	private readonly changing = new Map<string, Promise<unknown>>();
	private stopped = false;

	public constructor(private readonly deps: SecurityServiceDeps) {}

	public async stop(): Promise<void> {
		this.stopped = true;
		await Promise.allSettled([...this.handling.values(), ...this.changing.values()]);
	}

	// --- settings ---

	public async getSettings(guildId: string): Promise<SecuritySettings> {
		const cached = this.settings.get(guildId);
		if (cached) return cached;
		const settings = readSecuritySettings(await this.deps.db.securitySettings.findUnique({ where: { guildId } }));
		this.settings.set(guildId, settings);
		return settings;
	}

	public invalidate(guildId: string): void {
		this.settings.delete(guildId);
	}

	public update(guildId: string, patch: SecurityPatch): Promise<SecuritySettings> {
		return this.inTurn(guildId, async () => {
			const current = await this.readFresh(guildId);
			const { messages, ...fields } = patch;
			const next: SecuritySettings = { ...current, ...fields, messages: mergeSecurityMessages(current.messages, messages) };
			const problem = securityProblem(next);
			if (problem) throw new AppError('invalid_input', problem);
			this.assertPermissions(guildId, permissionsToChange(fields, next));
			await this.save(guildId, { ...fields, ...(messages ? { messages: next.messages } : {}) });
			if (fields.trapAction || messages?.trapWarning !== undefined) await this.refreshWarning(guildId, next);
			if (messages?.gate !== undefined) await this.refreshGate(guildId, next);
			return next;
		});
	}

	public status(settings: SecuritySettings, guildId: string): SecurityStatus {
		const { banner, splash } = this.deps.discord.guild(guildId);
		return { ...this.deps.discord.permissionStatus(guildId, neededPermissions(settings)), guildImages: { banner, splash } };
	}

	/** After the dashboard saved: read again and bring the posted messages up to date. */
	public sync(guildId: string): Promise<SecurityStatus> {
		return this.inTurn(guildId, async () => {
			const settings = await this.readFresh(guildId);
			await this.refreshWarning(guildId, settings);
			await this.refreshGate(guildId, settings);
			return this.status(settings, guildId);
		});
	}

	// --- trap channel ---

	public setTrap(guildId: string, channelId: string | null): Promise<SecuritySettings> {
		return this.inTurn(guildId, async () => {
			const { discord } = this.deps;
			const current = await this.readFresh(guildId);
			const needed = neededPermissions({ ...current, trapChannelId: channelId ?? 'new' });
			this.assertPermissions(guildId, channelId ? needed : [...needed, 'manageChannels']);
			if (channelId) {
				const problem = securityProblem({ ...current, trapChannelId: channelId }) ?? (await discord.trapChannelProblem(guildId, channelId));
				if (problem) throw new AppError('invalid_input', problem);
			}
			const trapChannelId = channelId ?? (await discord.createTrapChannel(guildId));
			const trapMessageId = await discord.send(guildId, trapChannelId, this.warning(guildId, current));
			if (!trapMessageId) {
				if (!channelId) await discord.deleteChannel(guildId, trapChannelId);
				throw new AppError('unavailable', '함정 채널에 경고를 올리지 못했어요. 시루가 그 채널에 글을 쓸 수 있는지 확인해 주세요.');
			}
			await this.save(guildId, { trapChannelId, trapMessageId });
			await this.removeWarning(guildId, current);
			return { ...current, trapChannelId, trapMessageId };
		});
	}

	public repostWarning(guildId: string): Promise<SecuritySettings> {
		return this.inTurn(guildId, async () => {
			const current = await this.readFresh(guildId);
			if (!current.trapChannelId) throw new AppError('conflict', '허니팟이 꺼져 있어요.');
			const trapMessageId = await this.deps.discord.send(guildId, current.trapChannelId, this.warning(guildId, current));
			if (!trapMessageId)
				throw new AppError('unavailable', '경고를 올리지 못했어요. 함정 채널이 있는지, 시루가 글을 쓸 수 있는지 확인해 주세요.');
			await this.save(guildId, { trapMessageId });
			await this.removeWarning(guildId, current);
			return { ...current, trapMessageId };
		});
	}

	public disableTrap(guildId: string): Promise<SecuritySettings> {
		return this.inTurn(guildId, async () => {
			const current = await this.readFresh(guildId);
			await this.save(guildId, { trapChannelId: null, trapMessageId: null });
			await this.removeWarning(guildId, current);
			return { ...current, trapChannelId: null, trapMessageId: null };
		});
	}

	// --- verification message ---

	/** Turns verification on, or moves its message or changes the role while it is on. */
	public setGate(guildId: string, channelId: string, roleId: string): Promise<SecuritySettings> {
		return this.inTurn(guildId, async () => {
			const { discord } = this.deps;
			const current = await this.readFresh(guildId);
			const useImage = !current.gateChannelId && current.gateMethod === 'turnstile' && (await this.deps.turnstileMissing());
			const next: SecuritySettings = {
				...current,
				gateChannelId: channelId,
				gateRoleId: roleId,
				gateMethod: useImage ? 'image' : current.gateMethod
			};
			this.assertPermissions(guildId, neededPermissions(next));
			const problem = securityProblem(next) ?? (await discord.roleProblem(guildId, roleId)) ?? (await discord.postProblem(guildId, channelId));
			if (problem) throw new AppError('invalid_input', problem);

			const stays =
				channelId === current.gateChannelId &&
				current.gateMessageId !== null &&
				(await discord.edit(guildId, channelId, current.gateMessageId, this.gate(guildId, next))) === 'ok';
			const gateMessageId = stays ? current.gateMessageId : await this.postGate(guildId, next);
			await this.save(guildId, { gateChannelId: channelId, gateRoleId: roleId, gateMethod: next.gateMethod, gateMessageId });
			if (!stays) await this.removeGate(guildId, current);
			return { ...next, gateMessageId };
		});
	}

	public repostGate(guildId: string): Promise<SecuritySettings> {
		return this.inTurn(guildId, async () => {
			const current = await this.readFresh(guildId);
			if (!current.gateChannelId) throw new AppError('conflict', '새 멤버 인증이 꺼져 있어요.');
			const gateMessageId = await this.postGate(guildId, current);
			await this.save(guildId, { gateMessageId });
			await this.removeGate(guildId, current);
			return { ...current, gateMessageId };
		});
	}

	public disableGate(guildId: string): Promise<SecuritySettings> {
		return this.inTurn(guildId, async () => {
			const current = await this.readFresh(guildId);
			await this.save(guildId, { gateChannelId: null, gateMessageId: null });
			await this.removeGate(guildId, current);
			return { ...current, gateChannelId: null, gateMessageId: null };
		});
	}

	// --- messages ---

	public async handleMessage(message: SecurityMessageIn): Promise<void> {
		if (this.stopped) return;
		const settings = await this.getSettings(message.guildId);
		const trapped = settings.trapChannelId !== null && [message.channelId, message.parentChannelId].includes(settings.trapChannelId);
		const hasSpam = settings.spamLevel !== 'off';
		const codes = settings.inviteFilter ? inviteCodes(message.content) : [];
		if (!trapped && !hasSpam && codes.length === 0) return;

		const key = `${message.guildId}:${message.userId}`;
		// Trusted members never trigger rules, so skip burst tracking before checking trust to avoid evicting real spammers.
		if (this.handling.has(key) || (await message.isTrusted())) return;

		const burst = settings.spamLevel === 'off' ? null : this.countBurst(message, SPAM_LIMITS[settings.spamLevel]);
		if (!trapped && !burst && codes.length === 0) return;

		if (trapped) return this.handleOnce(key, () => this.act('trap', message, settings, Date.now() - TRAP_SWEEP_MS, 0));
		if (burst) return this.handleOnce(key, () => this.act('spam', message, settings, burst[0]!, burst.length));
		if (await this.leadsElsewhere(message.guildId, codes)) await this.deps.discord.deleteMessage(message.channelId, message.messageId);
	}

	/** The deleted messages, or null when they are gone (7 days, or the member erased their data). */
	public async getIncident(guildId: string, id: string): Promise<{ userId: string; evidence: Evidence[] } | null> {
		const row = await this.deps.db.securityIncident.findUnique({ where: { id } });
		if (!row || row.guildId !== guildId || row.createdAt.getTime() < Date.now() - SECURITY_EVIDENCE_DAYS * DAY_MS) return null;
		const evidence = openJson(row.evidence, resolvePrivateDataKeys());
		return { userId: row.userId, evidence: Array.isArray(evidence) ? (evidence as Evidence[]) : [] };
	}

	public async getAlert(guildId: string, id: string): Promise<{ channelId: string; messageId: string } | null> {
		const row = await this.deps.db.securityIncident.findUnique({
			where: { id },
			select: { guildId: true, alertChannelId: true, alertMessageId: true }
		});
		if (!row || row.guildId !== guildId || !row.alertChannelId || !row.alertMessageId) return null;
		return { channelId: row.alertChannelId, messageId: row.alertMessageId };
	}

	private countBurst(message: SecurityMessageIn, limit: number): number[] | null {
		const key = `${message.guildId}:${message.userId}`;
		const recent = [...(this.bursts.get(key) ?? []), message.sentAt].filter((at) => at > message.sentAt - SPAM_WINDOW_MS);
		this.bursts.set(key, recent);
		return recent.length >= limit ? recent : null;
	}

	private async leadsElsewhere(guildId: string, codes: readonly string[]): Promise<boolean> {
		if (codes.length > INVITE_LOOKUP_MAX) return true;
		for (const code of codes) {
			let target = this.invites.get(code);
			if (target === undefined) {
				target = await this.deps.discord.inviteGuildId(guildId, code);
				if (target === undefined) continue;
				this.invites.set(code, target);
			}
			if (target !== guildId) return true;
		}
		return false;
	}

	private handleOnce(key: string, run: () => Promise<void>): Promise<void> {
		// Two messages can both pass the check before the first one gets here.
		const current = this.handling.get(key);
		if (current) return current;
		const task = run()
			.catch((error: unknown) =>
				this.deps.logger.error(`[security] 처리 실패 (${key}): ${error instanceof Error ? error.message : String(error)}`)
			)
			.finally(() => {
				this.handling.delete(key);
				this.bursts.delete(key);
			});
		this.handling.set(key, task);
		return task;
	}

	private async act(kind: SecurityKind, message: SecurityMessageIn, settings: SecuritySettings, since: number, burst: number): Promise<void> {
		const { discord } = this.deps;
		const { guildId, userId } = message;
		const action = kind === 'trap' ? settings.trapAction : settings.spamAction;

		const [first, punished] = await Promise.all([discord.sweep(guildId, userId, since), this.punish(kind, message, settings, action)]);
		await (this.deps.wait ?? delay)(LATE_MESSAGES_MS);
		const late = await discord.sweep(guildId, userId, since);
		const deleted = [...new Map([...first, ...late].map((item) => [item.messageId, item])).values()];
		this.deps.recordUsage?.(guildId);

		const key = `${guildId}:${userId}`;
		if (!settings.alertChannelId || this.alerted.has(key)) return;
		const evidence: Evidence[] = deleted.slice(0, EVIDENCE_MAX_MESSAGES).map(({ channelId, content }) => ({ channelId, content }));
		const incident = await this.deps.db.securityIncident.create({
			data: { guildId, userId, kind, evidence: sealJson(evidence, resolvePrivateDataKeys()) as Prisma.InputJsonValue },
			select: { id: true }
		});
		const alertMessageId = await discord.send(
			guildId,
			settings.alertChannelId,
			this.deps.messages.alert({
				kind,
				guildName: discord.guildName(guildId),
				userId,
				userName: message.userName,
				channelId: message.channelId,
				count: kind === 'trap' ? deleted.length : Math.max(burst, deleted.length),
				action,
				punished,
				incidentId: incident.id,
				message: settings.messages[kind === 'trap' ? 'trapAlert' : 'spamAlert']
			})
		);
		if (alertMessageId) {
			this.alerted.set(key, true);
			await this.deps.db.securityIncident.update({
				where: { id: incident.id },
				data: { alertChannelId: settings.alertChannelId, alertMessageId }
			});
		} else {
			// Nobody can open the deleted messages without the alert, so they are not kept.
			await this.deps.db.securityIncident.delete({ where: { id: incident.id } });
		}
	}

	private async punish(kind: SecurityKind, message: SecurityMessageIn, settings: SecuritySettings, action: SecurityAction): Promise<boolean> {
		if (action === 'delete') return true;
		const { discord, messages } = this.deps;
		const { guildId, userId } = message;
		if (!(await discord.canPunish(guildId, userId, action))) return false;
		const payload = messages.dm({
			kind,
			guildName: discord.guildName(guildId),
			userName: message.userName,
			action,
			message: settings.messages[kind === 'trap' ? 'trapDm' : 'spamDm']
		});
		// After a kick or a ban the bot may share no server with the member, so the DM goes first.
		let dmTimer: ReturnType<typeof setTimeout> | undefined;
		let timedOut = false;
		let punishSettled = false;
		let punished = false;
		const dmPromise = discord.dm(userId, payload).then(
			(lateRetract) => {
				if (timedOut && punishSettled && !punished) void lateRetract?.().catch(() => undefined);
				return lateRetract;
			},
			() => null
		);
		const timeoutPromise = new Promise<null>((resolve) => {
			dmTimer = setTimeout(() => {
				timedOut = true;
				resolve(null);
			}, DM_TIMEOUT_MS);
		});
		let retract: (() => Promise<void>) | null = null;
		try {
			retract = await Promise.race([dmPromise, timeoutPromise]);
		} finally {
			if (dmTimer) clearTimeout(dmTimer);
		}
		punished = await discord.punish(guildId, userId, action, kind);
		punishSettled = true;
		if (!punished) await retract?.();
		return punished;
	}

	private assertPermissions(guildId: string, needed: readonly SecurityPermission[]): void {
		const status = this.deps.discord.permissionStatus(guildId, needed);
		if (status.missingPermissions.length > 0) throw new SecurityPermissionError(status);
	}

	private warning(guildId: string, settings: SecuritySettings): MessageCreateOptions {
		return this.deps.messages.trapWarning({
			guildName: this.deps.discord.guildName(guildId),
			action: settings.trapAction,
			message: settings.messages.trapWarning
		});
	}

	private async refreshWarning(guildId: string, settings: SecuritySettings): Promise<void> {
		const { trapChannelId, trapMessageId } = settings;
		if (!trapChannelId || !trapMessageId) return;
		const result = await this.deps.discord.edit(guildId, trapChannelId, trapMessageId, this.warning(guildId, settings));
		if (result !== 'gone') return;
		const posted = await this.deps.discord.send(guildId, trapChannelId, this.warning(guildId, settings));
		if (posted) await this.save(guildId, { trapMessageId: posted });
	}

	private gate(guildId: string, settings: SecuritySettings): MessageCreateOptions {
		return this.deps.messages.gate({
			guildName: this.deps.discord.guildName(guildId),
			roleId: settings.gateRoleId!,
			message: settings.messages.gate
		});
	}

	private async postGate(guildId: string, settings: SecuritySettings): Promise<string> {
		const messageId = await this.deps.discord.send(guildId, settings.gateChannelId!, this.gate(guildId, settings));
		if (!messageId) throw new AppError('unavailable', '인증 안내를 올리지 못했어요. 인증 채널이 있는지, 시루가 글을 쓸 수 있는지 확인해 주세요.');
		return messageId;
	}

	private async refreshGate(guildId: string, settings: SecuritySettings): Promise<void> {
		const { gateChannelId, gateMessageId } = settings;
		if (!gateChannelId || !gateMessageId || !settings.gateRoleId) return;
		if ((await this.deps.discord.edit(guildId, gateChannelId, gateMessageId, this.gate(guildId, settings))) !== 'gone') return;
		await this.save(guildId, { gateMessageId: await this.postGate(guildId, settings) });
	}

	private async removeGate(guildId: string, settings: SecuritySettings): Promise<void> {
		if (settings.gateChannelId && settings.gateMessageId) await this.deps.discord.remove(guildId, settings.gateChannelId, settings.gateMessageId);
	}

	private async removeWarning(guildId: string, settings: SecuritySettings): Promise<void> {
		if (settings.trapChannelId && settings.trapMessageId) await this.deps.discord.remove(guildId, settings.trapChannelId, settings.trapMessageId);
	}

	private readFresh(guildId: string): Promise<SecuritySettings> {
		this.invalidate(guildId);
		return this.getSettings(guildId);
	}

	private async save(guildId: string, data: Partial<SecuritySettings>): Promise<void> {
		const { messages, gatePage, ...fields } = data;
		const row = {
			...fields,
			...(gatePage ? { gatePage: gatePage as Prisma.InputJsonValue } : {}),
			...(messages ? { messages: messages as Prisma.InputJsonValue } : {})
		};
		await this.deps.db.guild.createMany({ data: [{ id: guildId }], skipDuplicates: true });
		await this.deps.db.securitySettings.upsert({ where: { guildId }, create: { guildId, ...row }, update: row });
		this.invalidate(guildId);
	}

	/** Setting changes of one server run one after another, so two presses never leave two traps. */
	private inTurn<T>(guildId: string, run: () => Promise<T>): Promise<T> {
		const previous = this.changing.get(guildId) ?? Promise.resolve();
		const task = previous.catch(() => undefined).then(run);
		this.changing.set(guildId, task);
		const done = () => {
			if (this.changing.get(guildId) === task) this.changing.delete(guildId);
		};
		task.then(done, done);
		return task;
	}
}

export const createSecurityService = (deps: SecurityServiceDeps): SecurityService => new SecurityService(deps);
