import type { RedisSigning } from '@sirubot/utils/redisEnvelope';
import { botProfilePendingKey, botProfileStateEvent, type BotProfileStatePayload } from '@sirubot/utils';
import { BoundedMap } from '@sirubot/utils/boundedMap';
import { Guild, PermissionFlagsBits } from 'discord.js';
import type { RedisStore } from '../../music/index.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { consumeSignedPendingJson } from '../../../lib/pendingRedisJson.ts';
import type { RedisPublisher } from '../../../lib/redisPublisher.ts';
import { thrownCode } from '../../../lib/thrownError.ts';

const DISCORD_MISSING_PERMISSIONS = 50013;
const DISCORD_INVALID_FORM_BODY = 50035;
const HTTP_RATE_LIMITED = 429;

function mapApplyError(error: unknown, rawMessage: string): string {
	const code = thrownCode(error);
	const status = typeof error === 'object' && error !== null ? (error as { status?: unknown }).status : undefined;
	if (code === DISCORD_MISSING_PERMISSIONS || code === String(DISCORD_MISSING_PERMISSIONS)) {
		return 'missing_permission';
	}
	if (
		status === HTTP_RATE_LIMITED ||
		code === HTTP_RATE_LIMITED ||
		code === String(HTTP_RATE_LIMITED) ||
		/rate\s*limit|too fast|too many requests|avatar.*cooldown/i.test(rawMessage)
	) {
		return '프로필을 너무 자주 바꿨어요. 잠시 후 다시 시도해 주세요.';
	}
	if (
		code === DISCORD_INVALID_FORM_BODY ||
		code === String(DISCORD_INVALID_FORM_BODY) ||
		/invalid form body|image|avatar.*invalid|banner.*invalid/i.test(rawMessage)
	) {
		return 'Discord가 이 프로필을 받지 않았어요. 이름이나 이미지를 바꿔서 다시 시도해 주세요.';
	}
	return '프로필을 적용하지 못했어요.';
}

export type BotProfileState = BotProfileStatePayload;

interface PendingPayload {
	nickname?: string | null;
	avatar?: string | null;
	banner?: string | null;
}

export interface BotProfileServiceDeps {
	logger: AppLogger;
	signing: RedisSigning;
	publisher: Pick<RedisPublisher, 'publish'>;
	getRedisStore: () => Pick<RedisStore, 'getCacheValue' | 'deleteCacheValue'> | undefined;
	getGuild: (guildId: string) => Guild | undefined;
	getBotUsername: () => string | undefined;
}

export class BotProfileService {
	private readonly lastApplies = new BoundedMap<string, { ok: boolean; error: string | null; at: number }>(2_000);

	public constructor(private readonly deps: BotProfileServiceDeps) {}

	public async refreshForGuild(guildId: string): Promise<void> {
		const guild = this.deps.getGuild(guildId);
		if (!guild) return;
		try {
			await guild.members.fetchMe({ force: true });
			this.publishGuildProfileFromGuild(guild);
		} catch (error) {
			this.deps.logger.warn(`봇 프로필 최신 상태 조회 실패 (guild ${guildId}): ${error}`);
		}
	}

	public async applyForGuild(guildId: string): Promise<void> {
		const publish = this.deps.getRedisStore();
		if (!publish) {
			this.deps.logger.warn(`봇 프로필 적용을 위한 redisStore가 없어요 (guild ${guildId})`);
			return;
		}
		const guild = this.deps.getGuild(guildId);
		if (!guild) return;

		const payload = await consumeSignedPendingJson<PendingPayload>(
			publish,
			botProfilePendingKey(guildId),
			this.deps.signing,
			this.deps.logger,
			`봇 프로필 (guild ${guildId})`
		);
		if (!payload) return;

		const hasNickname = 'nickname' in payload;
		const hasAvatar = 'avatar' in payload;
		const hasBanner = 'banner' in payload;
		if (!hasNickname && !hasAvatar && !hasBanner) {
			this.deps.logger.debug(`봇 프로필 pending 변경점 없음 (guild ${guildId})`);
			return;
		}

		const startedAt = Date.now();
		const updates: { nick?: string | null; avatar?: string | null; banner?: string | null } = {};
		if (hasNickname) updates.nick = typeof payload.nickname === 'string' ? payload.nickname : null;
		if (hasAvatar) updates.avatar = typeof payload.avatar === 'string' ? payload.avatar : null;
		if (hasBanner) updates.banner = typeof payload.banner === 'string' ? payload.banner : null;

		try {
			const me = guild.members.me ?? (await guild.members.fetchMe());
			if (hasNickname && !(me.permissions.has(PermissionFlagsBits.ChangeNickname) || me.permissions.has(PermissionFlagsBits.ManageNicknames))) {
				this.recordLastApply(guildId, { ok: false, error: 'missing_permission', at: startedAt });
			} else {
				await guild.members.editMe(updates);
				this.recordLastApply(guildId, { ok: true, error: null, at: startedAt });
				this.deps.logger.info(`봇 프로필 적용 완료: ${guildId} (nickname: ${hasNickname}, avatar: ${hasAvatar}, banner: ${hasBanner})`);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			this.deps.logger.warn(`봇 프로필 Discord 적용 실패 (guild ${guildId}): ${message}`);
			this.recordLastApply(guildId, { ok: false, error: mapApplyError(error, message), at: startedAt });
		}

		this.publishGuildProfile(guildId);
	}

	private recordLastApply(guildId: string, entry: { ok: boolean; error: string | null; at: number }): void {
		this.lastApplies.set(guildId, entry);
	}

	public publishGuildProfile(guildId: string): void {
		const guild = this.deps.getGuild(guildId);
		if (!guild) return;
		this.publishGuildProfileFromGuild(guild);
	}

	public publishGuildProfileFromGuild(guild: Guild): void {
		try {
			const me = guild.members.me;
			if (!me) {
				// READY 직후 캐시가 아직 차 있지 않을 수 있어요 — 다음 이벤트에서 다시 퍼블리시해요.
				this.deps.logger.debug(`봇 멤버 캐시 미완성, 상태 퍼블리시 스킵 (guild ${guild.id})`);
				return;
			}

			const state: BotProfileState = {
				guildId: guild.id,
				nickname: me.nickname,
				username: me.user?.username ?? this.deps.getBotUsername() ?? '',
				guildAvatarUrl: me.avatarURL({ extension: 'png', size: 512 }),
				guildBannerUrl: me.bannerURL({ extension: 'png', size: 1024 }),
				globalAvatarUrl: me.user?.displayAvatarURL({ extension: 'png', size: 512 }) ?? null,
				canChangeNickname: me.permissions.has(PermissionFlagsBits.ChangeNickname) || me.permissions.has(PermissionFlagsBits.ManageNicknames),
				lastApply: this.lastApplies.get(guild.id) ?? null,
				updatedAt: Date.now()
			};

			this.deps.publisher.publish(botProfileStateEvent.channel(guild.id), state, `Bot profile state (guild ${guild.id})`);
		} catch (error) {
			this.deps.logger.debug(`봇 프로필 상태 퍼블리시 실패 (guild ${guild.id}): ${error}`);
		}
	}
}
