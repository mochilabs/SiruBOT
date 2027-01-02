import { z } from 'zod';
import type { ChartSource } from './types.ts';

/** Apple이 공개한 한국 인기곡 피드예요. 순위 값이 따로 없고 적힌 순서가 순위예요. */
const FEED_URL = 'https://rss.applemarketingtools.com/api/v2/kr/music/most-played/100/songs.json';

const feedSchema = z.object({
	feed: z.object({ results: z.array(z.object({ name: z.string(), artistName: z.string() })) })
});

export function parseApple(json: string) {
	return feedSchema.parse(JSON.parse(json)).feed.results.map(({ name, artistName }, index) => ({
		rank: index + 1,
		title: name.trim(),
		artist: artistName.trim()
	}));
}

export const apple: ChartSource = {
	id: 'apple',
	fetch: async (fetchText) => parseApple(await fetchText(FEED_URL))
};
