import type { ChartCandidate } from '@sirubot/utils/chartMatch';
import { z } from 'zod';

const TIMEOUT_MS = 10_000;

const searchSchema = z.object({
	loadType: z.string(),
	data: z.unknown()
});
const tracksSchema = z.array(
	z.object({
		encoded: z.string(),
		info: z.object({ title: z.string(), author: z.string(), length: z.number(), isStream: z.boolean() })
	})
);

export type YoutubeCandidate = ChartCandidate & { encoded: string };
export type YoutubeSearch = (query: string) => Promise<YoutubeCandidate[]>;

export function createYoutubeSearch(restUrl: string, password: string): YoutubeSearch {
	return async (query) => {
		const url = new URL(`${restUrl.replace(/\/+$/, '')}/v4/loadtracks`);
		url.searchParams.set('identifier', `ytsearch:${query}`);
		const response = await fetch(url, { headers: { authorization: password }, signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!response.ok) throw new Error(`Lavalink ${response.status}`);
		const { loadType, data } = searchSchema.parse(await response.json());
		if (loadType === 'empty') return [];
		if (loadType !== 'search') throw new Error(`Lavalink가 검색에 실패했어요 (${loadType})`);
		return tracksSchema.parse(data).map(({ encoded, info }) => ({
			encoded,
			info: { title: info.title, author: info.author, duration: info.length, isStream: info.isStream }
		}));
	};
}
