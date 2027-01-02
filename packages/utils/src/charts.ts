import { z } from 'zod';

export const MUSIC_CHARTS = {
	melon: { label: '멜론 TOP100' },
	genie: { label: '지니 TOP100' },
	'apple-kr': { label: 'Apple Music 한국 TOP100' },
	'apple-jp': { label: 'Apple Music 일본 TOP100' },
	'apple-us': { label: 'Apple Music 미국 TOP100' },
	'apple-gb': { label: 'Apple Music 영국 TOP100' }
} as const;

export type MusicChartId = keyof typeof MUSIC_CHARTS;

export const MUSIC_CHART_IDS = Object.keys(MUSIC_CHARTS) as [MusicChartId, ...MusicChartId[]];
export const MUSIC_CHART_SIZE = 100;

export const musicChartIdSchema = z.enum(MUSIC_CHART_IDS);

export const musicChartEntrySchema = z.object({
	rank: z.number().int().min(1).max(MUSIC_CHART_SIZE),
	title: z.string().min(1).max(300),
	artist: z.string().min(1).max(300),
	/** 미리 찾아 둔 유튜브 곡의 Lavalink 데이터예요. 아직 못 찾았으면 없어요. */
	encoded: z.string().min(1).max(10_000).optional()
});
export type MusicChartEntry = z.infer<typeof musicChartEntrySchema>;

export const musicChartSchema = z.object({
	id: musicChartIdSchema,
	/** 사이트에서 읽은 시각(epoch ms)이에요. */
	fetchedAt: z.number().int().positive(),
	entries: z.array(musicChartEntrySchema).min(1).max(MUSIC_CHART_SIZE)
});
export type MusicChart = z.infer<typeof musicChartSchema>;
