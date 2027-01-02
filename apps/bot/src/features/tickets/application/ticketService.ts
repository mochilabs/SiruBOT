import { ChannelType, Guild, GuildMember, OverwriteType, PermissionFlagsBits, TextChannel, type MessageCreateOptions } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { formatTicketChannelName, type TicketConfig } from '@sirubot/utils/ticket';
import type { PrismaClient, Ticket } from '@sirubot/prisma';
import { saveTicketTranscript, type UploadObject } from './ticketTranscript.ts';
import { AppError } from '../../../lib/appError.ts';
import { STOPPABLES_TIMEOUT_MS, type Stoppable } from '../../../lib/lifecycle.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { deletePostedMessage, resolvePanelChannel } from '../../../lib/panelChannel.ts';

const CHANNEL_DELETE_DELAY_MS = 5000;
const STOP_TIMEOUT_MS = STOPPABLES_TIMEOUT_MS - 500;
const DISCORD_MESSAGE_MAX_CHARS = 2000;
const INTERRUPTED_CLOSE_WINDOW_MS = 24 * 60 * 60_000;
const RESTARTING_MESSAGE = '시루를 다시 시작하는 중이에요. 잠시 후 다시 시도해 주세요.';

export const TOPIC_MAX_CHARS = 1000;

export interface TicketMessagePort {
	panel(config: TicketConfig): MessageCreateOptions;
	welcome(ticket: Ticket, options: { archives: boolean }): MessageCreateOptions;
	notice(message: string): MessageCreateOptions;
}

export interface TicketServiceDeps {
	db: PrismaClient;
	logger: AppLogger;
	messages: TicketMessagePort;
	uploadObject: UploadObject;
	/** Without a data-api gateway there is nowhere to keep transcripts, so closing deletes the channel as before. */
	isArchiveConfigured: () => boolean;
}

export class TicketService implements Stoppable {
	public readonly name = '티켓 채널 정리 예약';
	private readonly pendingChannelDeletes = new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => Promise<void> }>();
	private readonly inFlight = new Set<Promise<unknown>>();
	private readonly creating = new Set<string>();
	private readonly archiving = new Set<string>();
	private stopped = false;

	public constructor(private readonly deps: TicketServiceDeps) {}

	private get db() {
		return this.deps.db;
	}

	private track<T>(run: () => Promise<T>): Promise<T> {
		const promise: Promise<T> = (async () => run())().finally(() => {
			this.inFlight.delete(promise);
		});
		this.inFlight.add(promise);
		return promise;
	}

	/** DB는 이미 마감 상태라 종료 시 stop()이 남은 삭제를 즉시 실행해 고아 채널을 막아요. */
	public scheduleChannelDelete(channelId: string, run: () => Promise<void>): void {
		const existing = this.pendingChannelDeletes.get(channelId);
		if (existing) {
			clearTimeout(existing.timer);
			this.pendingChannelDeletes.delete(channelId);
		}
		if (this.stopped) {
			void this.track(run);
			return;
		}
		const timer = setTimeout(() => {
			this.pendingChannelDeletes.delete(channelId);
			void this.track(run);
		}, CHANNEL_DELETE_DELAY_MS);
		this.pendingChannelDeletes.set(channelId, { timer, run });
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		const pending = [...this.pendingChannelDeletes.values()];
		this.pendingChannelDeletes.clear();
		for (const entry of pending) clearTimeout(entry.timer);
		for (const entry of pending) void this.track(entry.run);
		const deadline = Date.now() + STOP_TIMEOUT_MS;
		while (this.inFlight.size > 0) {
			const remaining = deadline - Date.now();
			if (remaining <= 0) {
				this.deps.logger.warn(`[ticket] stop() timed out with ${this.inFlight.size} task(s) still running`);
				break;
			}
			let timer: ReturnType<typeof setTimeout> | undefined;
			const timedOut = await Promise.race([
				Promise.allSettled(this.inFlight).then(() => false),
				new Promise<boolean>((resolve) => {
					timer = setTimeout(() => resolve(true), remaining);
				})
			]);
			if (timer) clearTimeout(timer);
			if (timedOut) {
				this.deps.logger.warn(`[ticket] stop() timed out with ${this.inFlight.size} task(s) still running`);
				break;
			}
		}
	}

	public getConfig(guildId: string) {
		return this.db.ticketConfig.findUnique({
			where: { guildId }
		});
	}

	public async postPanel(guild: Guild, channelId?: string | null): Promise<{ messageId: string; channelId: string }> {
		if (this.stopped) throw new AppError('unavailable', RESTARTING_MESSAGE);
		return this.track(() => this.sendPanel(guild, channelId));
	}

	private async sendPanel(guild: Guild, channelId?: string | null): Promise<{ messageId: string; channelId: string }> {
		const config = await this.getConfig(guild.id);
		if (!config || !config.enabled) {
			throw new AppError('invalid_input', '티켓 기능이 꺼져 있어요. 먼저 티켓을 활성화해 주세요.');
		}
		const channel = resolvePanelChannel(guild, channelId ?? config.panelChannelId);
		if (!channel) {
			throw new AppError('not_found', '올릴 텍스트 채널을 찾을 수 없어요. 채널을 골라 주세요.');
		}

		const message = await channel.send(this.deps.messages.panel(config));
		try {
			await this.db.ticketConfig.update({
				where: { guildId: guild.id },
				data: { panelChannelId: channel.id, panelMessageId: message.id }
			});
		} catch (error) {
			await message.delete().catch(() => null);
			throw error;
		}
		if (config.panelMessageId && config.panelMessageId !== message.id) {
			await deletePostedMessage(guild, config.panelChannelId, config.panelMessageId);
		}
		return { messageId: message.id, channelId: channel.id };
	}

	public isStaff(member: GuildMember, config: { supportRoleIds: string[] } | null): boolean {
		if (member.permissions.has(PermissionFlagsBits.Administrator) || member.permissions.has(PermissionFlagsBits.ManageChannels)) {
			return true;
		}
		if (!config || config.supportRoleIds.length === 0) return false;
		return config.supportRoleIds.some((roleId) => member.roles.cache.has(roleId));
	}

	public async createTicket(
		guild: Guild,
		member: GuildMember,
		topic?: string
	): Promise<{ ok: true; ticket: Ticket; channel: TextChannel } | { ok: false; reason: string }> {
		if (this.stopped) return { ok: false, reason: RESTARTING_MESSAGE };
		// 같은 멤버가 연달아 눌러도 열린 티켓 수를 세는 시점이 겹치지 않게 한 번에 하나만 만들어요
		const createKey = `${guild.id}:${member.id}`;
		if (this.creating.has(createKey)) return { ok: false, reason: '티켓을 만드는 중이에요. 잠시만 기다려 주세요.' };
		this.creating.add(createKey);
		try {
			return await this.track(() => this.createTicketLocked(guild, member, topic));
		} finally {
			this.creating.delete(createKey);
		}
	}

	private async createTicketLocked(
		guild: Guild,
		member: GuildMember,
		topic?: string
	): Promise<{ ok: true; ticket: Ticket; channel: TextChannel } | { ok: false; reason: string }> {
		const config = await this.getConfig(guild.id);
		if (!config || !config.enabled) {
			return { ok: false, reason: '이 서버는 티켓 기능을 꺼 두었어요.' };
		}

		const openCount = await this.db.ticket.count({
			where: {
				guildId: guild.id,
				ownerId: member.id,
				status: 'open'
			}
		});

		if (openCount >= config.maxOpenPerUser) {
			return {
				ok: false,
				reason: `동시에 열 수 있는 티켓 수(${config.maxOpenPerUser}개)에 도달했어요. 열려 있는 티켓을 먼저 닫아 주세요.`
			};
		}

		const permissionOverwrites = [
			{
				id: guild.roles.everyone.id,
				type: OverwriteType.Role,
				deny: [PermissionFlagsBits.ViewChannel]
			},
			{
				id: guild.client.user.id,
				type: OverwriteType.Member,
				allow: [
					PermissionFlagsBits.ViewChannel,
					PermissionFlagsBits.SendMessages,
					PermissionFlagsBits.ManageChannels,
					PermissionFlagsBits.EmbedLinks,
					PermissionFlagsBits.AttachFiles,
					PermissionFlagsBits.ReadMessageHistory
				]
			},
			{
				id: member.id,
				type: OverwriteType.Member,
				allow: [
					PermissionFlagsBits.ViewChannel,
					PermissionFlagsBits.SendMessages,
					PermissionFlagsBits.AttachFiles,
					PermissionFlagsBits.ReadMessageHistory
				]
			}
		];

		for (const roleId of config.supportRoleIds) {
			if (guild.roles.cache.has(roleId)) {
				permissionOverwrites.push({
					id: roleId,
					type: OverwriteType.Role,
					allow: [
						PermissionFlagsBits.ViewChannel,
						PermissionFlagsBits.SendMessages,
						PermissionFlagsBits.AttachFiles,
						PermissionFlagsBits.ReadMessageHistory
					]
				});
			}
		}

		// 티켓 번호 트랜잭션 증가
		const updatedConfig = await this.db.ticketConfig.update({
			where: { guildId: guild.id },
			data: { ticketCounter: { increment: 1 } }
		});

		const ticketNumber = updatedConfig.ticketCounter;
		const channelName = formatTicketChannelName(ticketNumber);

		// 디스코드 채널 생성 (카테고리 지정 여부 반영)
		let channel: TextChannel;
		try {
			channel = (await guild.channels.create({
				name: channelName,
				type: ChannelType.GuildText,
				parent: config.categoryId ?? undefined,
				permissionOverwrites
			})) as TextChannel;
		} catch (error) {
			this.deps.logger.error(`[ticket] Failed to create channel for guild ${guild.id}: ${error}`);
			return { ok: false, reason: '채널을 만들지 못했어요. 시루에게 채널 관리 권한이 있는지 서버 관리자에게 확인해 주세요.' };
		}

		// DB 레코드 생성
		let ticket: Ticket;
		try {
			ticket = await this.db.ticket.create({
				data: {
					guildId: guild.id,
					channelId: channel.id,
					ticketNumber,
					ownerId: member.id,
					status: 'open'
				}
			});
		} catch (error) {
			// Don't leave an untrackable channel behind when the DB insert fails.
			await channel.delete('티켓 기록 생성 실패').catch(() => null);
			this.deps.logger.error(`[ticket] Failed to create ticket row for guild ${guild.id}: ${error}`);
			return { ok: false, reason: '티켓을 만들지 못했어요. 잠시 후 다시 시도해 주세요.' };
		}

		// 채널 첫 메시지 전송
		await this.sendMenu(channel, ticket).catch((err) =>
			this.deps.logger.warn(`[ticket] Failed to send welcome in channel ${channel.id}: ${err}`)
		);

		const topicText = topic?.trim();
		if (topicText) {
			const header = '**문의 내용**\n';
			const quoted = topicText
				.slice(0, TOPIC_MAX_CHARS)
				.split('\n')
				.map((line) => `> ${line}`)
				.join('\n')
				.slice(0, DISCORD_MESSAGE_MAX_CHARS - header.length);
			await channel
				.send({ content: `${header}${quoted}`, allowedMentions: { parse: [] } })
				.catch((err) => this.deps.logger.warn(`[ticket] Failed to send topic in channel ${channel.id}: ${err}`));
		}

		return { ok: true, ticket, channel };
	}

	public get archivesOnClose(): boolean {
		return this.deps.isArchiveConfigured();
	}

	/** 대화가 길어져도 버튼을 다시 찾을 수 있게 고정해요. 고정 권한이 없으면 메시지만 남겨요. */
	private async sendMenu(channel: TextChannel, ticket: Ticket): Promise<void> {
		const message = await channel.send(this.deps.messages.welcome(ticket, { archives: this.archivesOnClose }));
		await message.pin('티켓 메뉴').catch((error) => this.deps.logger.debug(`[ticket] Failed to pin menu in ${channel.id}: ${error}`));
	}

	public getOpenTicket(guildId: string, channelId: string): Promise<Ticket | null> {
		return this.db.ticket.findFirst({ where: { guildId, channelId, status: 'open' } });
	}

	public async repostMenu(guild: Guild, channelId: string): Promise<void> {
		const ticket = await this.getOpenTicket(guild.id, channelId);
		const channel = guild.channels.cache.get(channelId);
		if (!ticket || channel?.type !== ChannelType.GuildText) throw new AppError('not_found', '열려 있는 티켓 채널이 아니에요.');
		await this.sendMenu(channel, ticket);
	}

	/** 신청자를 뺀, 이 채널에 따로 추가한 사람들의 ID예요. */
	public invitedMemberIds(guild: Guild, ticket: Ticket): string[] {
		const channel = guild.channels.cache.get(ticket.channelId);
		if (channel?.type !== ChannelType.GuildText) return [];
		return [...channel.permissionOverwrites.cache.values()]
			.filter((overwrite) => overwrite.type === OverwriteType.Member)
			.map((overwrite) => overwrite.id)
			.filter((id) => id !== guild.client.user.id && id !== ticket.ownerId);
	}

	public async canManageMembers(guild: Guild, ticket: Ticket, member: GuildMember): Promise<boolean> {
		return ticket.ownerId === member.id || this.isStaff(member, await this.getConfig(guild.id));
	}

	/**
	 * 티켓 종료
	 */
	public async closeTicket(
		guild: Guild,
		channelId: string,
		closedByMember: GuildMember,
		reason?: string,
		options: { trusted?: boolean } = {}
	): Promise<{ ok: true; ticket: Ticket } | { ok: false; reason: string }> {
		if (this.stopped) return { ok: false, reason: RESTARTING_MESSAGE };
		return this.track(() => this.close(guild, channelId, closedByMember, reason, options));
	}

	private async close(
		guild: Guild,
		channelId: string,
		closedByMember: GuildMember,
		reason: string | undefined,
		options: { trusted?: boolean }
	): Promise<{ ok: true; ticket: Ticket } | { ok: false; reason: string }> {
		const ticket = await this.db.ticket.findUnique({
			where: { channelId }
		});

		if (!ticket || ticket.guildId !== guild.id || ticket.status !== 'open') {
			return { ok: false, reason: '진행 중인 티켓 채널이 아니에요.' };
		}

		const config = await this.getConfig(guild.id);
		const isStaff = this.isStaff(closedByMember, config);
		const isOwner = ticket.ownerId === closedByMember.id;

		// 유저 본인 또는 스태프만 닫을 수 있음. 대시보드 경유 요청은 대시보드가 서버 관리 권한을 이미 확인했어요.
		if (!options.trusted && !isOwner && !isStaff) {
			return { ok: false, reason: '티켓 신청자 또는 담당자만 티켓을 닫을 수 있어요.' };
		}

		const closed = await this.db.ticket.updateMany({
			where: { id: ticket.id, status: 'open' },
			data: {
				status: 'closed',
				closedById: closedByMember.id,
				closeReason: reason ?? '사용자나 스태프가 닫음',
				closedAt: new Date()
			}
		});
		if (closed.count !== 1) return { ok: false, reason: '진행 중인 티켓 채널이 아니에요.' };
		const updatedTicket = await this.db.ticket.findUniqueOrThrow({ where: { id: ticket.id } });

		const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
		if (channel?.isTextBased()) {
			// Reading a long channel takes minutes under Discord's rate limit, so the caller does not wait for it.
			this.startArchive(guild, channel as TextChannel, updatedTicket);
		}

		// 로그 채널 알림 (설정되어 있다면)
		if (config?.logChannelId) {
			const logChannel = guild.channels.cache.get(config.logChannelId);
			if (logChannel && logChannel.isTextBased() && 'send' in logChannel) {
				await (logChannel as TextChannel)
					.send({
						...this.deps.messages.notice(
							[
								`### ${emoji('clipboard')} 닫은 티켓 #${String(ticket.ticketNumber).padStart(4, '0')}`,
								`- **신청자**: <@${ticket.ownerId}>`,
								`- **닫은 사람**: <@${closedByMember.id}>`,
								`- **사유**: ${updatedTicket.closeReason}`
							].join('\n')
						),
						allowedMentions: { parse: [] }
					})
					.catch(() => null);
			}
		}

		return { ok: true, ticket: updatedTicket };
	}

	private startArchive(guild: Guild, channel: TextChannel, ticket: Ticket): void {
		if (this.archiving.has(channel.id) || this.pendingChannelDeletes.has(channel.id)) return;
		this.archiving.add(channel.id);
		void this.track(() => this.archiveAndDelete(guild, channel, ticket).finally(() => this.archiving.delete(channel.id)));
	}

	/**
	 * A restart can cut a close off between the DB update and the channel cleanup, and the ticket cannot be closed again.
	 * The requester's overwrite tells such a channel apart from one that was kept on purpose, where it is already gone.
	 */
	public async resumeInterruptedCloses(guilds: ReadonlyMap<string, Guild>): Promise<void> {
		const tickets = await this.db.ticket.findMany({
			where: { status: 'closed', closedAt: { gte: new Date(Date.now() - INTERRUPTED_CLOSE_WINDOW_MS) } }
		});
		for (const ticket of tickets) {
			const guild = guilds.get(ticket.guildId);
			const channel = guild?.channels.cache.get(ticket.channelId);
			if (!guild || channel?.type !== ChannelType.GuildText || !channel.permissionOverwrites.cache.has(ticket.ownerId)) continue;
			this.deps.logger.info(`[ticket] Resuming interrupted close of ${ticket.id} in channel ${channel.id}`);
			this.startArchive(guild, channel, ticket);
		}
	}

	private async archiveAndDelete(guild: Guild, channel: TextChannel, ticket: Ticket): Promise<void> {
		const { messages, logger } = this.deps;
		if (this.deps.isArchiveConfigured()) {
			const result = await saveTicketTranscript(this.deps, channel, ticket, ticket.closedById, ticket.closeReason);
			let recorded = false;
			if (result.ok) {
				recorded = await this.db.ticket
					.update({ where: { id: ticket.id }, data: { transcriptKey: result.key, transcribedAt: new Date() } })
					.then(
						() => true,
						(error) => {
							logger.error(`[ticket] Failed to record transcript key for ${ticket.id}: ${error}`);
							return false;
						}
					);
			}
			if (!result.ok || !result.complete || !recorded) {
				await this.keepClosedChannel(guild, channel, ticket.ownerId, result.ok && recorded);
				return;
			}
		}

		await channel.send(messages.notice(`${emoji('lock')} 티켓을 닫았어요. 이 채널은 곧 지워져요.`)).catch(() => null);
		this.scheduleChannelDelete(channel.id, () =>
			channel.delete('티켓을 닫고 채널 정리').then(
				() => undefined,
				(err) => logger.warn(`[ticket] Failed to delete channel ${channel.id}: ${err}`)
			)
		);
	}

	private async keepClosedChannel(guild: Guild, channel: TextChannel, ownerId: string, partiallySaved: boolean): Promise<void> {
		const reason = partiallySaved ? '대화가 너무 길어 최근 내용만 저장했어요.' : '대화 기록을 저장하지 못했어요.';
		const participants = [...channel.permissionOverwrites.cache.values()].filter(
			(overwrite) => overwrite.type === OverwriteType.Member && overwrite.id !== guild.client.user.id
		);
		// The owner's overwrite is what marks a close as unfinished (resumeInterruptedCloses), so it goes last.
		participants.sort((a, b) => Number(a.id === ownerId) - Number(b.id === ownerId));
		for (const { id } of participants) {
			await channel.permissionOverwrites
				.delete(id, '티켓 닫기')
				.catch((error) => this.deps.logger.warn(`[ticket] Failed to revoke access of ${id} in ${channel.id}: ${error}`));
		}
		await channel
			.send(this.deps.messages.notice(`${emoji('warning')} 티켓을 닫았지만 ${reason} 채널을 남겨 뒀으니 확인한 뒤 직접 지워 주세요.`))
			.catch(() => null);
	}

	/**
	 * 담당자 지정/해제 (Claim)
	 */
	public async toggleClaim(
		guild: Guild,
		channelId: string,
		member: GuildMember
	): Promise<{ ok: true; ticket: Ticket } | { ok: false; reason: string }> {
		const ticket = await this.db.ticket.findUnique({
			where: { channelId }
		});

		if (!ticket || ticket.guildId !== guild.id || ticket.status !== 'open') {
			return { ok: false, reason: '진행 중인 티켓 채널이 아니에요.' };
		}

		const config = await this.getConfig(guild.id);
		const isStaff = this.isStaff(member, config);
		if (!isStaff) {
			return { ok: false, reason: '스태프/담당자만 티켓을 담당할 수 있어요.' };
		}

		const isClaimedByMe = ticket.claimedById === member.id;
		const nextClaimedById = isClaimedByMe ? null : member.id;

		const updated = await this.db.ticket.update({
			where: { id: ticket.id },
			data: { claimedById: nextClaimedById }
		});

		const channel = guild.channels.cache.get(channelId);
		if (channel && channel.isTextBased()) {
			const msg = nextClaimedById
				? `${emoji('user')} <@${member.id}> 님이 이 티켓의 담당자로 지정됐어요.`
				: `${emoji('repeat')} <@${member.id}> 님이 티켓 담당을 해제했어요.`;
			await (channel as TextChannel).send({ ...this.deps.messages.notice(msg), allowedMentions: { parse: [] } }).catch(() => null);
		}

		return { ok: true, ticket: updated };
	}

	/**
	 * 티켓에 추가 멤버 초대/제외
	 */
	public async modifyMemberAccess(
		guild: Guild,
		channelId: string,
		targetMemberId: string,
		action: 'add' | 'remove',
		operator: GuildMember
	): Promise<{ ok: true } | { ok: false; reason: string }> {
		const ticket = await this.db.ticket.findUnique({
			where: { channelId }
		});

		if (!ticket || ticket.guildId !== guild.id || ticket.status !== 'open') {
			return { ok: false, reason: '진행 중인 티켓 채널이 아니에요.' };
		}

		const config = await this.getConfig(guild.id);
		const isStaff = this.isStaff(operator, config);
		const isOwner = ticket.ownerId === operator.id;

		if (!isOwner && !isStaff) {
			return { ok: false, reason: '티켓 신청자나 스태프만 참여자를 관리할 수 있어요.' };
		}

		if (action === 'remove') {
			if (targetMemberId === guild.client.user.id) return { ok: false, reason: '시루는 티켓에서 뺄 수 없어요.' };
			if (targetMemberId === ticket.ownerId) return { ok: false, reason: '티켓 신청자는 뺄 수 없어요. 티켓을 닫아 주세요.' };
		}

		const channel = guild.channels.cache.get(channelId) as TextChannel | undefined;
		if (!channel) {
			return { ok: false, reason: '채널을 찾을 수 없어요.' };
		}

		try {
			if (action === 'add') {
				await channel.permissionOverwrites.edit(targetMemberId, {
					ViewChannel: true,
					SendMessages: true,
					AttachFiles: true,
					ReadMessageHistory: true
				});
				await channel.send({
					...this.deps.messages.notice(`${emoji('wave')} <@${targetMemberId}> 님을 티켓에 추가했어요.`),
					allowedMentions: { parse: [] }
				});
			} else {
				await channel.permissionOverwrites.delete(targetMemberId);
				await channel.send({
					...this.deps.messages.notice(`${emoji('arrow_forward')} <@${targetMemberId}> 님을 티켓에서 뺐어요.`),
					allowedMentions: { parse: [] }
				});
			}
			return { ok: true };
		} catch (error) {
			this.deps.logger.error(`[ticket] Failed to ${action} member ${targetMemberId} in channel ${channelId}: ${error}`);
			return { ok: false, reason: '채널 권한을 바꾸지 못했어요. 시루에게 채널 관리 권한이 있는지 확인해 주세요.' };
		}
	}
}

export function createTicketService(deps: TicketServiceDeps): TicketService {
	return new TicketService(deps);
}
