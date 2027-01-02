import { z } from 'zod';

export const lyricsProviderSchema = z.enum(['lrclib', 'captions', 'netease', 'lrcmux']);
export type LyricsProvider = z.infer<typeof lyricsProviderSchema>;

/** exact는 실시간 가사로 써도 되는 길이, near는 더 나은 후보가 없을 때만, unknown은 길이를 몰라 싱크를 못 써요. */
export const lyricsTimingSchema = z.enum(['exact', 'near', 'unknown']);
export type LyricsTiming = z.infer<typeof lyricsTimingSchema>;

const lyricLineSchema = z.object({
	startMs: z.number(),
	text: z.string(),
	endMs: z.number().nullable().optional(),
	words: z.array(z.object({ startMs: z.number(), text: z.string() })).optional()
});

export const crawlerLyricsSchema = z.object({
	trackName: z.string(),
	artistName: z.string(),
	plainLyrics: z.string().nullable(),
	syncedLyrics: z.string().nullable(),
	durationSec: z.number().nullable().optional(),
	hasWordSync: z.boolean().optional(),
	wordSync: z.array(lyricLineSchema).nullable().optional(),
	matchKind: z.enum(['get', 'search', 'query', 'captions', 'netease', 'lrcmux']).optional(),
	captionTranslation: z.record(z.string(), z.string()).nullable().optional(),
	provider: lyricsProviderSchema.optional(),
	timing: lyricsTimingSchema.optional(),
	/** 답하지 못한 제공처가 있으면 false. 저장 기간을 짧게 잡아요. */
	complete: z.boolean().optional()
});
export type CrawlerLyrics = z.infer<typeof crawlerLyricsSchema>;

/** `result: null`은 가사가 없다는 답이에요. 확인하지 못한 실패는 502로 와요. */
export const crawlerLyricsResponseSchema = z.object({ result: crawlerLyricsSchema.nullable(), complete: z.boolean() });
export type CrawlerLyricsResponse = z.infer<typeof crawlerLyricsResponseSchema>;

export const lyricsProvidersResponseSchema = z.object({ enabled: z.array(lyricsProviderSchema) });

export const chaptersQuerySchema = z.object({
	videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
	durationMs: z.coerce
		.number()
		.int()
		.positive()
		.max(12 * 3600_000)
});

const youtubeChapterSchema = z.object({ name: z.string(), start: z.number(), end: z.number(), duration: z.number() });
export type YouTubeChapter = z.infer<typeof youtubeChapterSchema>;
export const chaptersResponseSchema = z.object({ chapters: z.array(youtubeChapterSchema) });

export const youtubeSuggestionsQuerySchema = z.object({
	q: z.string().trim().min(2).max(100)
});
export const suggestionsResponseSchema = z.object({ suggestions: z.array(z.string()) });

/** 번역하기 전의 오늘 운세예요. */
export const ohaasaRawSchema = z.object({
	date: z.string(),
	source: z.enum(['ohaasa', 'tv-asahi']),
	translated: z.boolean(),
	horoscopes: z.array(
		z.object({
			rank: z.number(),
			zodiacCode: z.string(),
			zodiac: z.object({ jp: z.string(), ko: z.string(), en: z.string() }),
			content: z.string(),
			lucky: z.string()
		})
	)
});
