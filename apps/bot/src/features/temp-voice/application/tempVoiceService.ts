import { WARN_COLOR, emoji } from '@sirubot/utils';
import {
	ChannelType,
	GuildMember,
	PermissionFlagsBits,
	type Channel,
	type Guild,
	type MessageCreateOptions,
	type VoiceBasedChannel,
	type VoiceState
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { KeyedTimers } from '../../../lib/keyedTimers.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';
import { thrownCode } from '../../../lib/thrownError.ts';

const UNKNOWN_CHANNEL = 10003;
const MISSING_ACCESS = 50001;

interface RoomInfo {
	guildId: string;
	ownerId: string;
}

interface JtcSettings {
	enabled: boolean;
	categoryId: string | null;
	markerChannelId: string | null;
	template: string;
	userLimit: number;
}

const MARKER_CHANNEL_NAME = '🔊 임시방 만들기';

const ROOMS_KEY_PREFIX = 'jtc:rooms:';
const roomsKey = (guildId: string) => `${ROOMS_KEY_PREFIX}${guildId}`;

export function jtcEmptyGraceText(emptyGraceMs: number): string {
	const totalSeconds = Math.round(emptyGraceMs / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	if (minutes === 0) return `${seconds}초`;
	if (seconds === 0) return `${minutes}분`;
	return `${minutes}분 ${seconds}초`;
}

const RESTORE_RETRY_MS = 5_000;
const RESTORE_MAX_ATTEMPTS = 12;
const RESTORE_GUILD_CONCURRENCY = 5;

export interface TempVoiceSettingsPort {
	getJtcSettings(guildId: string): Promise<JtcSettings>;
	setJtcCategory(guildId: string, categoryId: string | null, markerChannelId: string | null): Promise<unknown>;
}

export interface TempVoiceRoomStore {
	getFields(key: string): Promise<Record<string, string> | null>;
	setFields(key: string, fields: Record<string, string>): Promise<unknown>;
	deleteField(key: string, field: string): Promise<unknown>;
}

export interface TempVoiceDiscordPort {
	guildIds(): string[];
	fetchGuild(guildId: string): Promise<Guild>;
	fetchChannel(channelId: string): Promise<Channel | null>;
}

export interface TempVoiceMessagePort {
	notice(message: string, accentColor?: number): MessageCreateOptions;
}

export interface TempVoiceServiceDeps {
	logger: AppLogger;
	settings: TempVoiceSettingsPort;
	roomStore: TempVoiceRoomStore;
	discord: TempVoiceDiscordPort;
	messages: TempVoiceMessagePort;
	emptyGraceMs: number;
	recordUsage?: (guildId: string) => void;
	isEnabled?: (guildId: string) => Promise<boolean>;
}

export class TempVoiceService implements Stoppable {
	public readonly name = '임시 음성 채널 빈방 타이머';
	private stopped = false;
	private restoreRetryTimer: ReturnType<typeof setTimeout> | null = null;
	private readonly rooms = new Map<string, RoomInfo>();
	private readonly emptyTimers = new KeyedTimers('임시 음성 빈방 타이머');
	private readonly inFlightOps = new Set<Promise<void>>();
	private readonly creating = new Set<string>();

	public constructor(private readonly deps: TempVoiceServiceDeps) {}

	private trackOp(op: Promise<void>): Promise<void> {
		const tracked = op.finally(() => {
			this.inFlightOps.delete(tracked);
		});
		this.inFlightOps.add(tracked);
		return tracked;
	}

	public handleVoiceState(oldState: VoiceState, newState: VoiceState): Promise<void> {
		if (this.stopped) return Promise.resolve();
		return this.trackOp(
			(async () => {
				try {
					const guildId = newState.guild.id;
					await this.handleRoomTransitions(oldState, newState);

					const settings = await this.deps.settings.getJtcSettings(guildId);
					if (!settings.enabled || !settings.markerChannelId) return;

					const member = newState.member;
					if (!member || member.user.bot) return;
					if (newState.channelId === settings.markerChannelId && oldState.channelId !== settings.markerChannelId) {
						if (this.deps.isEnabled && !(await this.deps.isEnabled(guildId))) return;
						this.deps.recordUsage?.(guildId);
						await this.createRoom(member, settings);
					}
				} catch (error) {
					this.deps.logger.error(`[tempVoice] voice state handling failed (guild ${newState.guild.id}): ${error}`);
				}
			})()
		);
	}

	public handleChannelDelete(channelId: string): void {
		this.untrack(channelId);
	}

	public async restoreRooms(): Promise<boolean> {
		const guildIds = this.deps.discord.guildIds();
		let ok = true;
		for (let i = 0; i < guildIds.length; i += RESTORE_GUILD_CONCURRENCY) {
			const results = await Promise.all(guildIds.slice(i, i + RESTORE_GUILD_CONCURRENCY).map((guildId) => this.restoreGuild(guildId)));
			if (results.some((result) => !result)) ok = false;
		}
		return ok;
	}

	private async restoreGuild(guildId: string): Promise<boolean> {
		const records = await this.deps.roomStore.getFields(roomsKey(guildId));
		if (records === null) return false;

		for (const [channelId, ownerId] of Object.entries(records)) {
			if (this.rooms.has(channelId)) continue;
			const channel = await this.fetchRoom(channelId);
			if (channel === 'retry') {
				this.rooms.set(channelId, { guildId, ownerId });
				this.scheduleEmptyCheck(channelId);
				continue;
			}
			if (!channel || !channel.isVoiceBased()) {
				await this.deps.roomStore.deleteField(roomsKey(guildId), channelId);
				continue;
			}
			this.rooms.set(channelId, { guildId, ownerId });
			await this.checkEmpty(channelId, channel);
		}
		return true;
	}

	public async setupMarkerChannel(guildId: string, categoryId: string, markerChannelName?: string): Promise<string> {
		const guild = await this.deps.discord.fetchGuild(guildId);
		const category = await guild.channels.fetch(categoryId);
		if (!category || category.type !== ChannelType.GuildCategory) {
			throw new AppError('invalid_input', '카테고리 채널만 선택할 수 있어요.');
		}

		const targetName =
			markerChannelName
				?.replace(/["*`|\\]/g, '')
				.trim()
				.slice(0, 100) || undefined;
		const settings = await this.deps.settings.getJtcSettings(guildId);
		let marker = settings.markerChannelId ? await guild.channels.fetch(settings.markerChannelId).catch(() => null) : null;
		let createdMarker = false;

		if (marker && marker.isVoiceBased()) {
			if (marker.parentId !== categoryId) await marker.setParent(categoryId);
			if (targetName && marker.name !== targetName) await marker.setName(targetName);
		} else {
			marker = await guild.channels.create({
				name: targetName ?? MARKER_CHANNEL_NAME,
				type: ChannelType.GuildVoice,
				parent: categoryId
			});
			createdMarker = true;
		}

		try {
			await this.deps.settings.setJtcCategory(guildId, categoryId, marker.id);
		} catch (error) {
			if (createdMarker) await marker.delete('임시 음성 마커 설정 저장 실패').catch(() => undefined);
			throw error;
		}
		return marker.id;
	}

	private async handleRoomTransitions(oldState: VoiceState, newState: VoiceState): Promise<void> {
		const leftId = oldState.channelId;
		const rightId = newState.channelId;
		if (leftId === rightId) return;

		if (leftId) {
			const room = this.rooms.get(leftId);
			if (room) {
				if (oldState.member && room.ownerId === oldState.member.id) {
					await this.handleOwnerLeave(leftId, room, oldState.member);
				}
				await this.checkEmpty(leftId, oldState.channel);
			}
		}

		if (rightId && this.rooms.has(rightId)) {
			this.clearEmptyTimer(rightId);
		}
	}

	private async handleOwnerLeave(channelId: string, room: RoomInfo, member: GuildMember): Promise<void> {
		const channel = member.guild.channels.cache.get(channelId);
		if (!channel || !channel.isVoiceBased()) {
			this.untrack(channelId);
			return;
		}

		const successors = channel.members.filter((m) => !m.user.bot && m.id !== member.id);
		if (successors.size === 0) return;

		const successor = successors.first();
		if (!successor) return;

		try {
			await channel.permissionOverwrites.edit(successor.id, { ManageChannels: true, MoveMembers: true });
		} catch (error) {
			this.deps.logger.warn(`[tempVoice] failed to transfer ownership overwrite in ${channelId} to ${successor.id}: ${error}`);
			return;
		}
		await channel.permissionOverwrites.delete(member.id).catch((error) => {
			this.deps.logger.warn(`[tempVoice] failed to remove previous owner overwrite in ${channelId}: ${error}`);
		});
		room.ownerId = successor.id;
		await this.persistRoom(room.guildId, channelId, successor.id);
	}

	private async checkEmpty(channelId: string, channel: VoiceState['channel']): Promise<void> {
		if (!channel || !channel.isVoiceBased()) {
			this.untrack(channelId);
			return;
		}

		const humans = channel.members.filter((m) => !m.user.bot);
		if (humans.size > 0) {
			this.clearEmptyTimer(channelId);
			return;
		}

		if (this.emptyTimers.has(channelId)) return;
		this.scheduleEmptyCheck(channelId);
	}

	private scheduleEmptyCheck(channelId: string): void {
		if (this.stopped) return;
		this.emptyTimers.set(channelId, () => this.deleteIfEmpty(channelId), this.deps.emptyGraceMs);
	}

	/**
	 * Discord가 방이 없거나 볼 수 없다고 답할 때만 null이에요. 네트워크 오류나 rate limit은 'retry'예요.
	 * 이걸 없는 방으로 보면 기록이 지워지고 방은 끝까지 정리되지 않아요.
	 */
	private async fetchRoom(channelId: string): Promise<Channel | null | 'retry'> {
		try {
			return await this.deps.discord.fetchChannel(channelId);
		} catch (error) {
			const code = thrownCode(error);
			if (code === UNKNOWN_CHANNEL || code === MISSING_ACCESS) return null;
			this.deps.logger.warn(`[tempVoice] room fetch failed, retrying later (channel ${channelId}): ${error}`);
			return 'retry';
		}
	}

	private async deleteIfEmpty(channelId: string): Promise<void> {
		this.emptyTimers.clear(channelId);
		if (this.stopped || !this.rooms.has(channelId)) return;

		// 사람이 돌아온 뒤 untrack하면 영구 고아 방이 되므로, 채널이 없거나 실제로 비어서 삭제된 경우에만 추적을 끝낸다
		const channel = await this.fetchRoom(channelId);
		if (channel === 'retry') {
			this.scheduleEmptyCheck(channelId);
			return;
		}
		if (!channel || !channel.isVoiceBased()) {
			this.untrack(channelId);
			return;
		}

		const humans = channel.members.filter((m) => !m.user.bot);
		if (humans.size > 0) {
			// Voice-state events re-arm the check when the room actually empties; polling an occupied room never ends.
			this.clearEmptyTimer(channelId);
			return;
		}

		try {
			await channel.delete(`임시 음성 채널: ${jtcEmptyGraceText(this.deps.emptyGraceMs)}간 비어 있음`);
			this.untrack(channelId);
		} catch (error) {
			this.deps.logger.error(`[tempVoice] failed to delete empty room ${channelId}: ${error}`);
			this.scheduleEmptyCheck(channelId);
		}
	}

	private async createRoom(member: GuildMember, settings: JtcSettings): Promise<VoiceBasedChannel | null> {
		const guildId = member.guild.id;
		// 같은 멤버의 중복 진입만 막는다 — guild-wide 락이면 다른 멤버의 동시 생성이 버려진다
		const createKey = `${guildId}:${member.id}`;
		if (this.creating.has(createKey)) return null;

		const owned = [...this.rooms.entries()].find(([, room]) => room.guildId === guildId && room.ownerId === member.id);
		if (owned) {
			const ownedChannel = member.guild.channels.cache.get(owned[0]);
			if (ownedChannel?.isVoiceBased()) {
				await member.voice.setChannel(ownedChannel).catch(() => null);
				this.clearEmptyTimer(owned[0]);
				return ownedChannel;
			}
			this.untrack(owned[0]);
		}

		this.creating.add(createKey);
		try {
			const channel = await member.guild.channels.create({
				name: this.renderName(settings.template, member.displayName),
				type: ChannelType.GuildVoice,
				parent: settings.categoryId ?? undefined,
				userLimit: settings.userLimit > 0 ? settings.userLimit : undefined,
				permissionOverwrites: [{ id: member.id, allow: [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers] }]
			});
			this.rooms.set(channel.id, { guildId, ownerId: member.id });
			await this.persistRoom(guildId, channel.id, member.id);
			try {
				await member.voice.setChannel(channel);
			} catch (moveError) {
				// 방 생성·추적은 성공했고 이동만 실패한 상태 — 유예 확인을 걸어 빈 방이면 정리한다
				this.deps.logger.warn(`[tempVoice] failed to move member into created room ${channel.id}: ${moveError}`);
				this.scheduleEmptyCheck(channel.id);
				return channel;
			}
			return channel;
		} catch (error) {
			this.deps.logger.error(`[tempVoice] failed to create room for guild ${guildId}: ${error}`);
			try {
				const settings = await this.deps.settings.getJtcSettings(guildId);
				const marker = settings.markerChannelId ? member.guild.channels.cache.get(settings.markerChannelId) : undefined;
				if (marker?.isTextBased()) {
					await marker.send(
						this.deps.messages.notice(`${emoji('error')} 임시 음성 채널을 만들지 못했어요. 잠시 후 다시 시도해 주세요.`, WARN_COLOR)
					);
				}
			} catch (notifyError) {
				this.deps.logger.debug(`[tempVoice] failed to notify room create failure: ${notifyError}`);
			}
			return null;
		} finally {
			this.creating.delete(createKey);
		}
	}

	private renderName(template: string, displayName: string): string {
		const sanitized = displayName.replace(/["*`|\\]/g, '').trim() || '사용자';
		const rendered = template.replaceAll('{user}', sanitized).trim() || `${sanitized}의 방`;
		return rendered.slice(0, 100);
	}

	private untrack(channelId: string): void {
		const room = this.rooms.get(channelId);
		this.rooms.delete(channelId);
		this.clearEmptyTimer(channelId);
		if (room) void this.deps.roomStore.deleteField(roomsKey(room.guildId), channelId);
	}

	private async persistRoom(guildId: string, channelId: string, ownerId: string): Promise<void> {
		await this.deps.roomStore.setFields(roomsKey(guildId), { [channelId]: ownerId });
	}

	public async restoreWithRetry(attempt = 1): Promise<void> {
		if (this.stopped) return;
		const restored = await this.restoreRooms().catch((error: unknown) => {
			this.deps.logger.error(`[tempVoice] room restore failed: ${error}`);
			return false;
		});
		if (restored) {
			this.deps.logger.debug('[tempVoice] 임시방 추적 복원 완료');
			return;
		}
		if (attempt >= RESTORE_MAX_ATTEMPTS) {
			this.deps.logger.warn('[tempVoice] Redis 미연결로 임시방 추적을 복원하지 못했어요 (메모리 전용 모드)');
			return;
		}
		if (this.stopped) return;
		this.restoreRetryTimer = setTimeout(() => void this.restoreWithRetry(attempt + 1), RESTORE_RETRY_MS);
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		if (this.restoreRetryTimer) clearTimeout(this.restoreRetryTimer);
		this.restoreRetryTimer = null;
		await this.emptyTimers.stop();
		await Promise.allSettled([...this.inFlightOps]);
	}

	private clearEmptyTimer(channelId: string): void {
		this.emptyTimers.clear(channelId);
	}
}

export function createTempVoiceService(deps: TempVoiceServiceDeps): TempVoiceService {
	return new TempVoiceService(deps);
}

export type { JtcSettings };
