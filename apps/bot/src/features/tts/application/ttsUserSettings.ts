import type { PrismaClient } from '@sirubot/prisma';
import { MemoryCache } from '@sirubot/utils';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { TtsEmotion } from './ttsService.ts';

export type TtsChannel = 'both' | 'left' | 'right';

export const TTS_CHANNELS: readonly TtsChannel[] = ['left', 'both', 'right'];

export function normalizeTtsChannel(value: string | null | undefined): TtsChannel {
	return TTS_CHANNELS.includes(value as TtsChannel) ? (value as TtsChannel) : 'both';
}

export const TTS_EMOTIONS: readonly TtsEmotion[] = ['neutral', 'happy', 'sad', 'angry', 'whisper'];

export function normalizeTtsEmotion(value: string | null | undefined): TtsEmotion {
	return TTS_EMOTIONS.includes(value as TtsEmotion) ? (value as TtsEmotion) : 'neutral';
}

export interface TtsUserPreset {
	enabled: boolean;
	voice: string | null;
	channel: TtsChannel;
	emotion: TtsEmotion;
}

export const DEFAULT_TTS_USER_PRESET: TtsUserPreset = { enabled: false, voice: null, channel: 'both', emotion: 'neutral' };

const CACHE_TTL_MS = 60_000;

export interface TtsUserSettingsDeps {
	db: Pick<PrismaClient, 'ttsUserSetting'>;
	logger: AppLogger;
}

export class TtsUserSettingsService {
	private readonly cache = new MemoryCache<string, TtsUserPreset>({ ttl: CACHE_TTL_MS, maxSize: 500 });

	public constructor(private readonly deps: TtsUserSettingsDeps) {}

	public async get(guildId: string, userId: string): Promise<TtsUserPreset> {
		const key = `${guildId}:${userId}`;
		const cached = this.cache.get(key);
		if (cached) return cached;
		let preset: TtsUserPreset = DEFAULT_TTS_USER_PRESET;
		try {
			const row = await this.deps.db.ttsUserSetting.findUnique({ where: { guildId_userId: { guildId, userId } } });
			if (row)
				preset = {
					enabled: row.enabled,
					voice: row.voice,
					channel: normalizeTtsChannel(row.channel),
					emotion: normalizeTtsEmotion(row.emotion)
				};
		} catch (error) {
			this.deps.logger.error(
				`[ttsUserSettings] 조회 실패 guild=${guildId} user=${userId}: ${error instanceof Error ? error.message : String(error)}`
			);
		}
		this.cache.set(key, preset);
		return preset;
	}

	/** 개인정보 삭제 뒤 이 샤드의 캐시에 남은 설정을 바로 버려요. */
	public forgetUser(userId: string): void {
		this.cache.deleteWhere((key) => key.endsWith(`:${userId}`));
	}

	/** 설정 저장 — upsert 후 같은 키 캐시 갱신. DB 실패 시 false. */
	public async set(guildId: string, userId: string, patch: Partial<Omit<TtsUserPreset, 'enabled'>> & { enabled?: boolean }): Promise<boolean> {
		try {
			const current = await this.get(guildId, userId);
			const next: TtsUserPreset = {
				enabled: patch.enabled ?? current.enabled,
				voice: patch.voice !== undefined ? patch.voice : current.voice,
				channel: patch.channel ?? current.channel,
				emotion: patch.emotion ?? current.emotion
			};
			await this.deps.db.ttsUserSetting.upsert({
				where: { guildId_userId: { guildId, userId } },
				create: { guildId, userId, ...next },
				update: { ...next }
			});
			this.cache.set(`${guildId}:${userId}`, next);
			return true;
		} catch (error) {
			this.deps.logger.error(
				`[ttsUserSettings] 저장 실패 guild=${guildId} user=${userId}: ${error instanceof Error ? error.message : String(error)}`
			);
			return false;
		}
	}
}
