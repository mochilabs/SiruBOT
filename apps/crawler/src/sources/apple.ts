import type { MusicChartId } from '@sirubot/utils/charts';
import { z } from 'zod';
import type { ChartSource } from './types.ts';

type AppleChartId = Extract<MusicChartId, `apple-${string}`>;

/** Apple이 나라마다 공개한 인기곡 피드예요. 순위 값이 따로 없고 적힌 순서가 순위예요. */
const feedUrl = (country: string) => `https://rss.applemarketingtools.com/api/v2/${country}/music/most-played/100/songs.json`;

const feedSchema = z.object({
	feed: z.object({ results: z.array(z.object({ name: z.string(), artistName: z.string(), artworkUrl100: z.string().optional() })) })
});

export function parseApple(json: string) {
	return feedSchema.parse(JSON.parse(json)).feed.results.map(({ name, artistName, artworkUrl100 }, index) => ({
		rank: index + 1,
		title: name.trim(),
		artist: artistName.trim(),
		artworkUrl: artworkUrl100?.replace(/\/100x100([a-z]*\.\w+)$/, '/200x200$1')
	}));
}

export const createApple = (id: AppleChartId): ChartSource => ({
	id,
	fetch: async (fetchText) => parseApple(await fetchText(feedUrl(id.slice('apple-'.length))))
});
