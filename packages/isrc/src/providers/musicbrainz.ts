import { z } from 'zod';
import { getJson } from '../http.js';
import { SerialRateLimiter } from '../rateLimit.js';
import type { IsrcCandidate, IsrcProvider, IsrcSearchTerms, ProviderContext } from '../types.js';

const NAME = 'musicbrainz';
const BASE = 'https://musicbrainz.org/ws/2';
// MusicBrainz allows 1 request per second.
const MIN_INTERVAL_MS = 1_100;
export const DEFAULT_MUSICBRAINZ_USER_AGENT = 'SiruBOT/0.1 ( https://github.com/mochilabs/SiruBOT )';

const searchSchema = z.object({
	recordings: z
		.array(
			z.object({
				id: z.string(),
				title: z.string(),
				length: z.number().nullable().optional(),
				isrcs: z.array(z.string()).max(50).optional(),
				'artist-credit': z
					.array(z.object({ name: z.string(), artist: z.object({ name: z.string() }).optional() }))
					.max(50)
					.optional()
			})
		)
		.max(100)
		.default([])
});

// Lucene phrase: only `\` and `"` need escaping inside quotes.
function phrase(value: string): string {
	return `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

export interface MusicBrainzProviderOptions {
	userAgent?: string;
	limiter?: SerialRateLimiter;
}

export function createMusicBrainzProvider(options: MusicBrainzProviderOptions = {}): IsrcProvider {
	const limiter = options.limiter ?? new SerialRateLimiter(MIN_INTERVAL_MS);
	const userAgent = options.userAgent ?? DEFAULT_MUSICBRAINZ_USER_AGENT;

	return {
		name: NAME,
		async search(terms: IsrcSearchTerms, ctx: ProviderContext): Promise<IsrcCandidate[]> {
			const url = new URL(`${BASE}/recording`);
			url.searchParams.set('query', `recording:${phrase(terms.title)} AND artist:${phrase(terms.artist)}`);
			url.searchParams.set('fmt', 'json');
			url.searchParams.set('limit', '10');
			const body = await limiter.schedule(() => getJson(NAME, url, searchSchema, ctx, { 'user-agent': userAgent }), ctx.signal);
			return body.recordings.flatMap((recording) => {
				const isrcs = [...new Set((recording.isrcs ?? []).filter((value) => value.length > 0))];
				const credits = recording['artist-credit'] ?? [];
				if (isrcs.length === 0 || !recording.length || credits.length === 0) return [];
				const names = credits.flatMap((credit) =>
					credit.artist && credit.artist.name !== credit.name ? [credit.name, credit.artist.name] : [credit.name]
				);
				const artist = credits.map((credit) => credit.name).join(' ');
				const durationMs = recording.length;
				return isrcs.map((isrc) => ({
					isrc,
					title: recording.title,
					artist,
					contributors: names,
					durationMs,
					provider: NAME,
					externalId: recording.id,
					// the query constrains the artist field, so alias hits count as artist evidence
					artistFieldMatched: true
				}));
			});
		}
	};
}
