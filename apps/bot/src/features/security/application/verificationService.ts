import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { PrismaClient } from '@sirubot/prisma';
import { MemoryCache } from '@sirubot/utils';
import { VERIFY_LINK_MINUTES, type SecurityMessageKey, type SecuritySettings, type SecurityVariables } from '@sirubot/utils/security';
import type { MessageCreateOptions } from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { KeyedTimers } from '../../../lib/keyedTimers.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';

const LINK_MS = VERIFY_LINK_MINUTES * 60_000;
const CAPTCHA_MS = 10 * 60_000;
const CAPTCHA_TRIES = 3;
/** Asking for another picture again and again is how a reader looks for an easy one. */
const CAPTCHA_PICTURES = 8;
const REVIEW_COOLDOWN_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Without letters that look alike when they are bent: B8, G6, I1, O0Q, S5, Z2. */
const CAPTCHA_LETTERS = 'ACDEFHJKLMNPRTUVWXY3479';
const CAPTCHA_LENGTH = 5;

export type TurnstileState = 'ready' | 'missing' | 'down';

export interface VerifyMember {
	id: string;
	name: string;
	handle?: string;
	avatarUrl?: string;
}

/** One private screen: a message the server may rewrite, and what is attached to it. */
export interface VerifyScreen {
	key: Extract<SecurityMessageKey, `verif${string}` | 'reviewSent'>;
	variables: SecurityVariables;
	link?: { url: string; expiresAt: number };
	image?: Buffer;
}

/** `refused` when the role itself must not be handed out, `failed` for anything else. */
export type GrantResult = 'granted' | 'refused' | 'failed';

export interface VerificationDiscordPort {
	guild(guildId: string): { name: string; icon: string | null; banner: string | null; splash: string | null };
	hasRole(guildId: string, userId: string, roleId: string): Promise<boolean>;
	grantRole(guildId: string, userId: string, roleId: string): Promise<GrantResult>;
	send(guildId: string, channelId: string, payload: MessageCreateOptions): Promise<string | null>;
	dm(userId: string, payload: MessageCreateOptions): Promise<unknown>;
}

export interface VerificationMessagePort {
	reviewAlert(input: { guildName: string; member: VerifyMember; days: number; settings: SecuritySettings }): MessageCreateOptions;
	reviewDm(input: { guildName: string; member: VerifyMember; settings: SecuritySettings }): MessageCreateOptions;
}

export interface VerificationServiceDeps {
	db: Pick<PrismaClient, 'verifySession'>;
	logger: AppLogger;
	getSettings: (guildId: string) => Promise<SecuritySettings>;
	getDashboardUrl: () => string | null;
	turnstileState: () => Promise<TurnstileState>;
	renderCaptcha: (text: string) => Promise<Buffer | null>;
	discord: VerificationDiscordPort;
	messages: VerificationMessagePort;
	recordUsage?: (guildId: string) => void;
}

type GateSettings = SecuritySettings & { gateChannelId: string; gateRoleId: string };
type ShowScreen = (screen: VerifyScreen) => Promise<unknown>;

interface CaptchaState {
	answer: string | null;
	wrong: number;
	pictures: number;
}

const DISCORD_EPOCH_MS = 1_420_070_400_000;
export const accountDays = (userId: string, now = Date.now()): number =>
	Math.max(0, Math.floor((now - Number(BigInt(userId) >> 22n) - DISCORD_EPOCH_MS) / DAY_MS));

export const verifyTokenHash = (token: string): string => createHash('sha256').update(token).digest('hex');

const keyOf = (guildId: string, userId: string) => `${guildId}:${userId}`;

export class VerificationService implements Stoppable {
	public readonly name = '새 멤버 인증';
	private readonly captchas = new MemoryCache<string, CaptchaState>({ ttl: CAPTCHA_MS, maxSize: 10_000 });
	private readonly resting = new MemoryCache<string, true>({ ttl: CAPTCHA_MS, maxSize: 10_000 });
	private readonly reviews = new MemoryCache<string, true>({ ttl: REVIEW_COOLDOWN_MS, maxSize: 10_000 });
	private readonly waiting = new Map<string, { member: VerifyMember; show: ShowScreen }>();
	private readonly expiry = new KeyedTimers('인증 링크 만료');

	public constructor(private readonly deps: VerificationServiceDeps) {}

	public async stop(): Promise<void> {
		this.waiting.clear();
		await this.expiry.stop();
	}

	public async start(guildId: string, member: VerifyMember, show: ShowScreen): Promise<VerifyScreen> {
		const settings = await this.gateSettings(guildId);
		if (await this.deps.discord.hasRole(guildId, member.id, settings.gateRoleId)) return this.screen('verifyAlready', guildId, member, settings);
		if (accountDays(member.id) < settings.gateMinDays) {
			return this.screen('verifyWait', guildId, member, settings, { '{일수}': String(settings.gateMinDays) });
		}
		return settings.gateMethod === 'image' ? this.picture(guildId, member, settings) : this.link(guildId, member, settings, show);
	}

	public async answer(guildId: string, member: VerifyMember, text: string): Promise<VerifyScreen> {
		const settings = await this.gateSettings(guildId);
		const key = keyOf(guildId, member.id);
		if (this.resting.has(key)) return this.screen('verifyRest', guildId, member, settings);
		const state = this.captchas.get(key);
		if (settings.gateMethod !== 'image' || !state?.answer) return this.screen('verifyExpired', guildId, member, settings);

		const right = text.trim().toUpperCase() === state.answer;
		if (right) {
			this.captchas.delete(key);
			return this.pass(guildId, member, settings);
		}
		const wrong = state.wrong + 1;
		if (wrong >= CAPTCHA_TRIES) return this.rest(guildId, member, settings);
		// One picture, one answer.
		this.captchas.set(key, { ...state, answer: null, wrong });
		return this.screen('verifyWrong', guildId, member, settings, { '{횟수}': String(CAPTCHA_TRIES - wrong) });
	}

	/** The member passed the web page. Throws with what the page should say when the role cannot be given. */
	public async completeLink(guildId: string, userId: string): Promise<void> {
		const settings = await this.gateSettings(guildId);
		if (accountDays(userId) < settings.gateMinDays) {
			throw new AppError('forbidden', '이 서버는 새로 만든 계정을 운영진이 직접 확인해요. 디스코드에서 인증 버튼을 다시 눌러 주세요.');
		}
		const key = keyOf(guildId, userId);
		const opened = this.waiting.get(key);
		const done = await this.pass(guildId, opened?.member ?? { id: userId, name: '' }, settings);
		this.expiry.clear(key);
		this.waiting.delete(key);
		// The page already says it worked, so an old screen in Discord is not worth failing for.
		await opened?.show(done).catch((error: unknown) => this.deps.logger.debug(`[verify] 화면 바꾸기 실패: ${String(error)}`));
	}

	public async requestReview(guildId: string, member: VerifyMember): Promise<VerifyScreen> {
		const settings = await this.gateSettings(guildId);
		const { discord, messages } = this.deps;
		if (await discord.hasRole(guildId, member.id, settings.gateRoleId)) return this.screen('verifyAlready', guildId, member, settings);
		const key = keyOf(guildId, member.id);
		const sent = this.screen('reviewSent', guildId, member, settings);
		if (this.reviews.has(key)) return sent;
		this.reviews.set(key, true);
		const payload = messages.reviewAlert({ guildName: discord.guild(guildId).name, member, days: accountDays(member.id), settings });
		if (settings.alertChannelId && (await discord.send(guildId, settings.alertChannelId, payload))) return sent;
		this.reviews.delete(key);
		throw new AppError('unavailable', '운영진에게 전할 채널이 없어요. 서버 운영진에게 직접 말해 주세요.');
	}

	public async approve(guildId: string, member: VerifyMember): Promise<{ roleId: string }> {
		const settings = await this.gateSettings(guildId);
		const { discord, messages } = this.deps;
		await this.grant(guildId, member.id, settings);
		await discord.dm(member.id, messages.reviewDm({ guildName: discord.guild(guildId).name, member, settings }));
		return { roleId: settings.gateRoleId };
	}

	private async gateSettings(guildId: string): Promise<GateSettings> {
		const settings = await this.deps.getSettings(guildId);
		if (!settings.gateChannelId || !settings.gateRoleId) throw new AppError('conflict', '이 서버는 지금 인증을 쓰지 않아요.');
		return settings as GateSettings;
	}

	private screen(
		key: VerifyScreen['key'],
		guildId: string,
		member: VerifyMember,
		settings: GateSettings,
		variables: SecurityVariables = {}
	): VerifyScreen {
		return {
			key,
			variables: {
				'{유저이름}': member.name,
				'{서버}': this.deps.discord.guild(guildId).name,
				'{역할}': `<@&${settings.gateRoleId}>`,
				...variables
			}
		};
	}

	private async pass(guildId: string, member: VerifyMember, settings: GateSettings): Promise<VerifyScreen> {
		await this.grant(guildId, member.id, settings);
		this.deps.recordUsage?.(guildId);
		return this.screen('verified', guildId, member, settings);
	}

	private async grant(guildId: string, userId: string, settings: GateSettings): Promise<void> {
		const result = await this.deps.discord.grantRole(guildId, userId, settings.gateRoleId);
		if (result === 'granted') return;
		if (result === 'refused') {
			throw new AppError(
				'unavailable',
				'지금은 이 서버의 인증 역할을 줄 수 없어요. 운영진에게 보안 설정에서 인증 역할을 확인해 달라고 해 주세요.'
			);
		}
		throw new AppError(
			'unavailable',
			'역할을 주지 못했어요. 서버에 아직 있는지 확인하고, 계속 안 되면 운영진에게 시루봇 권한을 봐 달라고 해 주세요.'
		);
	}

	private async link(guildId: string, member: VerifyMember, settings: GateSettings, show: ShowScreen): Promise<VerifyScreen> {
		const { db, discord } = this.deps;
		const dashboardUrl = this.deps.getDashboardUrl();
		if (!dashboardUrl || (await this.deps.turnstileState()) !== 'ready') return this.screen('verifyDown', guildId, member, settings);

		const token = randomBytes(32).toString('base64url');
		const expiresAt = Date.now() + LINK_MS;
		const { name, icon, banner, splash } = discord.guild(guildId);
		// Only the newest link works.
		await db.verifySession.deleteMany({ where: { guildId, userId: member.id } });
		await db.verifySession.create({
			data: {
				id: verifyTokenHash(token),
				guildId,
				userId: member.id,
				guildName: name,
				guildIcon: icon,
				guildBanner: banner,
				guildSplash: splash,
				memberName: member.name,
				memberHandle: member.handle,
				memberAvatar: member.avatarUrl,
				expiresAt: new Date(expiresAt)
			}
		});
		const key = keyOf(guildId, member.id);
		this.waiting.set(key, { member, show });
		this.expiry.set(
			key,
			async () => {
				this.waiting.delete(key);
				await show(this.screen('verifyExpired', guildId, member, settings));
			},
			LINK_MS
		);
		return { ...this.screen('verifyLink', guildId, member, settings), link: { url: `${dashboardUrl}/verify/${token}`, expiresAt } };
	}

	private async picture(guildId: string, member: VerifyMember, settings: GateSettings): Promise<VerifyScreen> {
		const key = keyOf(guildId, member.id);
		if (this.resting.has(key)) return this.screen('verifyRest', guildId, member, settings);
		const state = this.captchas.get(key) ?? { answer: null, wrong: 0, pictures: 0 };
		if (state.pictures >= CAPTCHA_PICTURES) return this.rest(guildId, member, settings);
		const answer = Array.from({ length: CAPTCHA_LENGTH }, () => CAPTCHA_LETTERS[randomInt(CAPTCHA_LETTERS.length)]).join('');
		const image = await this.deps.renderCaptcha(answer);
		if (!image) return this.screen('verifyDown', guildId, member, settings);
		this.captchas.set(key, { ...state, answer, pictures: state.pictures + 1 });
		return { ...this.screen('verifyImage', guildId, member, settings), image };
	}

	private rest(guildId: string, member: VerifyMember, settings: GateSettings): VerifyScreen {
		const key = keyOf(guildId, member.id);
		this.captchas.delete(key);
		this.resting.set(key, true);
		return this.screen('verifyRest', guildId, member, settings);
	}
}

export const createVerificationService = (deps: VerificationServiceDeps): VerificationService => new VerificationService(deps);

const TURNSTILE_CHECK_MS = 3_000;

/** Asks the dashboard whether its verification page works, at most twice a minute. */
export function createTurnstileCheck(getDashboardUrl: () => string | null, fetchFn: typeof fetch = fetch): () => Promise<TurnstileState> {
	const cache = new MemoryCache<string, TurnstileState>({ ttl: 30_000, maxSize: 1 });
	return async () => {
		const base = getDashboardUrl();
		if (!base) return 'missing';
		const cached = cache.get(base);
		if (cached) return cached;
		const state = await fetchFn(`${base}/api/verify/status`, { signal: AbortSignal.timeout(TURNSTILE_CHECK_MS) })
			.then(async (res): Promise<TurnstileState> => {
				if (!res.ok) return 'down';
				return ((await res.json()) as { turnstile?: unknown }).turnstile === true ? 'ready' : 'missing';
			})
			.catch((): TurnstileState => 'down');
		cache.set(base, state);
		return state;
	};
}
