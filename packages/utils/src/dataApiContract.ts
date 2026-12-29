import { z } from 'zod';
import { REPEAT_MODES, THEME_PRESET_DEFAULT, THEME_PRESETS } from './guildSettingsContract.js';
import { greetingConfigSchema } from './memberGreeting.js';
import { redisIdSchema } from './redisChannels.js';

export const discordUserIdSchema = redisIdSchema.regex(/^\d+$/, 'Discord 사용자 ID 형식이어야 해요.');

const nullableNumber = z.number().finite().nullable().default(null);

export const profileCardTopTracksSchema = z
	.array(
		z.object({
			title: z.string().trim().max(120),
			artist: z.string().trim().max(120),
			thumbnailUrl: z.string().url().nullable().default(null)
		})
	)
	.max(3)
	.default([]);

export const profileCardNowPlayingSchema = z
	.object({
		title: z.string().trim().min(1).max(200),
		artist: z.string().trim().max(120).default(''),
		thumbnailUrl: z.string().url().nullable().default(null)
	})
	.nullable()
	.default(null);

export const profileCardSchema = z.object({
	preset: z.enum(['dark', 'ticket', 'dashboard', 'light', 'aura']).default('dark'),
	themePreset: z.enum(THEME_PRESETS).default(THEME_PRESET_DEFAULT),
	bannerUrl: z.string().url().nullable().default(null),
	listenText: z.string().trim().max(40).default(''),
	checkinStreak: z.number().int().min(0).max(100_000).nullable().default(null),
	userId: redisIdSchema,
	displayName: z.string().trim().min(1).max(64),
	username: z.string().trim().min(1).max(64),
	avatarUrl: z.string().url().nullable().default(null),
	zodiacCode: z.string().trim().max(16).nullable().default(null),
	zodiacKo: z.string().trim().max(32).default(''),
	zodiacJp: z.string().trim().max(32).nullable().default(null),
	birthMonth: z.number().int().min(1).max(12).nullable().default(null),
	birthDay: z.number().int().min(1).max(31).nullable().default(null),
	status: z.enum(['online', 'idle', 'dnd', 'invisible']).default('online'),
	statusLabel: z.string().trim().max(24).default(''),
	intro: z.string().trim().max(120).default(''),
	accountCreated: z.string().trim().max(40).nullable().default(null),
	guildJoinedAt: z.string().trim().max(40).nullable().default(null),
	roleChips: z.array(z.string().trim().min(1).max(100)).max(4).default([]),
	guildTag: z
		.string()
		.trim()
		.min(1)
		.max(8)
		.regex(/^[A-Za-z0-9]+$/, '영문/숫자 태그만 지원해요 (최대 8자).')
		.nullable()
		.default(null),
	guildTagBadgeUrl: z.string().url().nullable().default(null),
	playlistCount: z.number().int().min(0).max(1000).default(0),
	requestedCount: z.number().int().min(0).max(10_000_000).default(0),
	topTracks: profileCardTopTracksSchema,
	nowPlaying: profileCardNowPlayingSchema
});
export type ProfileCardRequest = z.input<typeof profileCardSchema>;

export const memberCardContextSchema = z.object({
	userId: redisIdSchema,
	username: z.string().trim().min(1).max(64),
	displayName: z.string().trim().min(1).max(64),
	guildName: z.string().trim().max(64).nullable().default(null),
	avatarUrl: z.string().url().nullable().default(null),
	memberCount: z.number().int().min(0).max(100_000_000)
});
export type MemberCardRenderContext = z.input<typeof memberCardContextSchema>;

export const memberCardSchema = z.object({
	guildId: redisIdSchema,
	kind: z.enum(['welcome', 'goodbye', 'birthday']),
	config: greetingConfigSchema,
	context: memberCardContextSchema
});
export type MemberCardRequest = z.input<typeof memberCardSchema>;

export const greetingBackgroundSchema = z.object({
	dataUri: z
		.string()
		.regex(/^data:image\/(png|jpeg|webp|gif);base64,/, 'PNG, JPEG, WEBP, GIF 형식만 지원해요.')
		.max(12_000_000)
});

export const nowPlayingCardSchema = z.object({
	trackId: z.string().trim().min(1).max(200),
	title: z.string().trim().min(1).max(200),
	artist: z.string().trim().max(200).default(''),
	artworkUrl: z.string().url().nullable().default(null),
	positionMs: z
		.number()
		.int()
		.min(0)
		.max(24 * 3600_000)
		.default(0),
	durationMs: z
		.number()
		.int()
		.min(0)
		.max(24 * 3600_000)
		.default(0),
	isStream: z.boolean().default(false),
	isPaused: z.boolean().default(false),
	repeatMode: z.enum(REPEAT_MODES).default('off'),
	isRecommended: z.boolean().default(false),
	nextTracks: z
		.array(
			z.object({
				title: z.string().trim().min(1).max(200),
				artist: z.string().trim().max(200).nullable().default(null)
			})
		)
		.max(3)
		.default([]),
	queueCount: z.number().int().min(0).max(10_000).default(0),
	queueRemainingMs: z
		.number()
		.int()
		.min(0)
		.max(24 * 3600_000)
		.default(0),
	volume: z.number().int().min(0).max(1000).nullable().default(null),
	nodeId: z.string().trim().min(1).max(100).nullable().default(null),
	// Keep 300 chars to stay compatible with older bot instances that still include Discord custom emoji markup.
	brandLine: z.string().trim().min(1).max(300).nullable().default(null),
	chapter: z
		.object({
			name: z.string().trim().min(1).max(120),
			startMs: z
				.number()
				.int()
				.min(0)
				.max(24 * 3600_000),
			endMs: z
				.number()
				.int()
				.min(0)
				.max(24 * 3600_000)
		})
		.nullable()
		.default(null),
	requester: z
		.object({
			name: z.string().trim().min(1).max(64),
			avatarUrl: z.string().url().nullable().default(null)
		})
		.nullable()
		.default(null),
	trackUrl: z.string().url().nullable().default(null),
	filters: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
	sourceName: z.string().trim().min(1).max(40).nullable().default(null)
});
export type NowPlayingCardRequest = z.input<typeof nowPlayingCardSchema>;

export const ohaasaCardSchema = z.object({
	zodiacCode: z.string().regex(/^(0[1-9]|1[0-2])$/),
	rank: z.number().int().min(1).max(12),
	luckyItem: z.string().trim().max(300).optional(),
	luckyKey: z.string().trim().max(300).optional(),
	date: z.string().trim().max(40).default('')
});
export type OhaasaCardRequest = z.input<typeof ohaasaCardSchema>;

export const ohaasaTopCardSchema = z.object({
	items: z
		.array(
			z.object({
				zodiacCode: z.string().regex(/^(0[1-9]|1[0-2])$/),
				rank: z.number().int().min(1).max(12)
			})
		)
		.min(1)
		.max(3),
	date: z.string().trim().max(40).default('')
});
export type OhaasaTopCardRequest = z.input<typeof ohaasaTopCardSchema>;

export const weatherCardSchema = z.object({
	scope: z.enum(['now', 'today', 'tomorrow', 'week']),
	locationLabel: z.string().trim().min(1).max(80),
	observedAt: z.string().trim().max(40).default(''),
	weatherCode: z.number().int().nullable().default(null),
	weatherText: z.string().trim().max(40).default(''),
	isDay: z.boolean().nullable().default(null),
	temperatureC: nullableNumber,
	feelsLikeC: nullableNumber,
	humidityPercent: nullableNumber,
	windSpeedKmh: nullableNumber,
	cloudCoverPercent: nullableNumber,
	precipitationMm: nullableNumber,
	airQuality: z
		.object({
			pm25: nullableNumber,
			pm10: nullableNumber,
			pm25GradeKo: z.string().trim().max(12).default(''),
			pm10GradeKo: z.string().trim().max(12).default('')
		})
		.nullable()
		.default(null),
	daily: z
		.array(
			z.object({
				date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
				weatherCode: z.number().int().nullable().default(null),
				weatherText: z.string().trim().max(40).default(''),
				tempMin: nullableNumber,
				tempMax: nullableNumber,
				precipitationProbabilityMaxPct: nullableNumber,
				precipitationSumMm: nullableNumber,
				windSpeedMaxKmh: nullableNumber
			})
		)
		.max(7)
		.default([])
});
export type WeatherCardRequest = z.input<typeof weatherCardSchema>;
export type WeatherCardInput = z.infer<typeof weatherCardSchema>;

export const wrappedCardSchema = z.object({
	userId: discordUserIdSchema,
	guildId: redisIdSchema.nullable().default(null),
	displayName: z.string().trim().min(1).max(64),
	avatarUrl: z.string().url().nullable().default(null),
	period: z.enum(['month', 'year', 'all']).default('month')
});
export type WrappedCardRequest = z.input<typeof wrappedCardSchema>;

export const VOICE_SERVER_CARD_MAX_SAMPLES = 180;

/** 음성 서버(Lavalink 노드) 하나의 최근 기록이에요. 연결이 끊겼던 때는 값이 null이고, 그래프에서 끊어서 그려요. */
export const voiceServerCardSchema = z.object({
	themePreset: z.string().max(20).default(''),
	samples: z
		.array(
			z.object({
				at: z.number().int().nonnegative(),
				pingMs: z.number().int().nonnegative().nullable(),
				playing: z.number().int().nonnegative().nullable()
			})
		)
		.min(2)
		.max(VOICE_SERVER_CARD_MAX_SAMPLES)
});
export type VoiceServerCardRequest = z.input<typeof voiceServerCardSchema>;
export type VoiceServerCardInput = z.infer<typeof voiceServerCardSchema>;

export const captchaImageSchema = z.object({ text: z.string().regex(/^[A-Z0-9]{4,8}$/) });
export type CaptchaImageRequest = z.input<typeof captchaImageSchema>;

// --- Query schemas & shared HTTP response contracts ---

export const lyricsQuerySchema = z
	.object({
		q: z.string().trim().min(1).max(200).optional(),
		title: z.string().trim().min(1).max(200).optional(),
		artist: z.string().trim().max(200).default(''),
		durationMs: z.coerce
			.number()
			.int()
			.min(0)
			.max(24 * 3600 * 1000)
			.default(0),
		source: z.string().trim().max(40).optional(),
		videoId: z
			.string()
			.regex(/^[\w-]{11}$/)
			.optional(),
		/** Skips the stored result, at most once per 10 minutes for a track. */
		refresh: z.literal('1').optional(),
		/** `cached` returns only a stored translation and never starts a new one. */
		translation: z.literal('cached').optional()
	})
	.refine((v) => v.q || v.title, { message: '검색어 또는 곡 제목이 필요해요.' });
export type LyricsQuery = z.input<typeof lyricsQuerySchema>;

export interface LyricsResult {
	trackName: string;
	artistName: string;
	plainLyrics: string | null;
	syncedLyrics: string | null;
	provider?: 'lrclib' | 'captions' | 'netease' | 'lrcmux';
	/** Follow line by line only when `exact`. `near` is 3 to 10 seconds off the track length, or has lines past its end: fine to read. */
	timing?: 'exact' | 'near' | 'unknown';
	translation?: { status: 'ready' | 'pending' | 'none'; lines: Record<string, string> | null };
}

export const OHAASA_HISTORY_MAX_DAYS = 365;

export const ohaasaHistoryQuerySchema = z.object({
	days: z.coerce.number().int().min(1).max(OHAASA_HISTORY_MAX_DAYS).default(30)
});

/** One broadcast day: `ranks` maps zodiac code ("01"-"12") to that day's rank (1-12). */
export interface OhaasaHistoryDay {
	date: string;
	ranks: Record<string, number>;
}

export interface OhaasaHistoryResponse {
	days: OhaasaHistoryDay[];
}

export const weatherQuerySchema = z.object({
	location: z.string().trim().min(1).max(200),
	scope: z.enum(['now', 'today', 'tomorrow', 'week']).default('now')
});

export const deliveryTrackQuerySchema = z.object({
	carrier: z.string().trim().min(1).max(100),
	number: z.string().trim().min(4).max(50)
});

export const deliveryCarriersQuerySchema = z.object({
	q: z.string().trim().max(100).default('')
});

export const chaptersQuerySchema = z.object({
	videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
	durationMs: z.coerce
		.number()
		.int()
		.positive()
		.max(12 * 3600_000)
});

export interface YouTubeChapter {
	name: string;
	start: number;
	end: number;
	duration: number;
}

export const youtubeSuggestionsQuerySchema = z.object({
	q: z.string().trim().min(2).max(100)
});

export const sponsorBlockQuerySchema = z.object({
	videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/)
});

export const ZODIAC_MAP: Record<string, { jp: string; ko: string; en: string }> = {
	'01': { jp: 'おひつじ座', ko: '양자리', en: 'Aries' },
	'02': { jp: 'おうし座', ko: '황소자리', en: 'Taurus' },
	'03': { jp: 'ふたご座', ko: '쌍둥이자리', en: 'Gemini' },
	'04': { jp: 'かに座', ko: '게자리', en: 'Cancer' },
	'05': { jp: 'しし座', ko: '사자자리', en: 'Leo' },
	'06': { jp: 'おとめ座', ko: '처녀자리', en: 'Virgo' },
	'07': { jp: 'てんびん座', ko: '천칭자리', en: 'Libra' },
	'08': { jp: 'さそり座', ko: '전갈자리', en: 'Scorpio' },
	'09': { jp: 'いて座', ko: '사수자리', en: 'Sagittarius' },
	'10': { jp: 'やぎ座', ko: '염소자리', en: 'Capricorn' },
	'11': { jp: 'みずがめ座', ko: '물병자리', en: 'Aquarius' },
	'12': { jp: 'うお座', ko: '물고기자리', en: 'Pisces' }
};

export interface HoroscopeData {
	rank: number;
	zodiacCode: string;
	zodiac: { jp: string; ko: string; en: string };
	content: string;
	lucky: string;
}

export interface DailyHoroscope {
	date: string;
	source: 'ohaasa' | 'tv-asahi';
	translated: boolean;
	horoscopes: HoroscopeData[];
}

export type PlaybackEventType =
	'track_start' | 'track_end' | 'track_stuck' | 'track_error' | 'queue_end' | 'playback_abort' | 'node_disconnect' | 'node_error';

export interface PlaybackEvent {
	type: PlaybackEventType;
	guildId: string | null;
	nodeId: string | null;
	shardId: number | null;
	trackTitle: string | null;
	trackAuthor: string | null;
	trackId: string | null;
	reason: string | null;
	consecutiveErrors: number;
	count: number;
	at: number;
}

export interface StorageUploadResponse {
	key: string;
	url: string | null;
}
