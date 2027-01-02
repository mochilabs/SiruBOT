import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import type { CrawlerLyrics } from '@sirubot/utils/crawlerContract';
import type { LyricsTrackQuery } from '@sirubot/utils/lyricsQuery';
import { z } from 'zod';
import { fetchLyricsForTrack, fetchLyricsFrom, PROVIDER_ORDER } from '../providers/lyricsSearch.ts';
import { LyricsNotFoundError } from '../providers/lyricsShared.ts';
import { coverageKind, onlyFoundBy, summarizeCoverage, type CoverageSample } from './lyricsCoverageReport.ts';

// 가사 제공처마다 몇 곡을 찾는지 재요. 저장된 결과를 읽지도 쓰지도 않아요.
// --file=tracks.json 없이 실행하면 DB에서 많이 튼 곡을 골라요. --limit=100, --out=result.json, --each=1 (제공처마다 따로)

const START_INTERVAL_MS = 500;
const LOOKUP_TIMEOUT_MS = 10_000;

const arg = (name: string) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);

const tracksSchema = z.array(
	z.object({
		title: z.string(),
		artist: z.string(),
		durationMs: z.number(),
		sourceName: z.string().nullish(),
		videoId: z.string().nullish()
	})
);

async function loadTracks(limit: number): Promise<LyricsTrackQuery[]> {
	const file = arg('file');
	if (file) return tracksSchema.parse(JSON.parse(await readFile(file, 'utf8'))).slice(0, limit);
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error('Pass --file=tracks.json or set DATABASE_URL');
	// DB 패키지는 이 스크립트만 쓰는 개발 의존성이라 여기서 불러요. 운영 이미지에는 없어요.
	const [{ PrismaPg }, { PrismaClient }] = await Promise.all([import('@prisma/adapter-pg'), import('@sirubot/prisma')]);
	const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
	try {
		const rows = await db.track.findMany({
			orderBy: { totalPlays: 'desc' },
			take: limit,
			select: { title: true, artist: true, duration: true, source: true }
		});
		return rows.map((row) => ({ title: row.title, artist: row.artist, durationMs: row.duration, sourceName: row.source }));
	} finally {
		await db.$disconnect();
	}
}

async function measure(track: string, source: string, lookup: () => Promise<CrawlerLyrics | null>): Promise<CoverageSample> {
	const start = Date.now();
	const done = (kind: CoverageSample['kind'], result?: CrawlerLyrics | null): CoverageSample => ({
		track,
		source,
		kind,
		ms: Date.now() - start,
		...(result ? { matched: `${result.artistName} - ${result.trackName} (${result.provider}, ${result.durationSec ?? '?'}s)` } : {})
	});
	try {
		const result = await lookup();
		return done(coverageKind(result), result);
	} catch (error) {
		return done(error instanceof LyricsNotFoundError ? 'none' : 'error');
	}
}

function lookupsFor(query: LyricsTrackQuery): [string, () => Promise<CrawlerLyrics | null>][] {
	// 따로 재요. 같이 재면 같은 곳에 두 번씩 물어서 막히고, 실제보다 적게 찾아요.
	if (arg('each') === undefined) return [['combined', () => fetchLyricsForTrack(query)]];
	return PROVIDER_ORDER.filter((provider) => provider !== 'captions' || query.videoId).map((provider) => [
		provider,
		() => fetchLyricsFrom(provider, query, AbortSignal.timeout(LOOKUP_TIMEOUT_MS))
	]);
}

async function measureTrack(query: LyricsTrackQuery): Promise<CoverageSample[]> {
	const name = `${query.artist} - ${query.title}`;
	return Promise.all(lookupsFor(query).map(([source, lookup]) => measure(name, source, lookup)));
}

async function main(): Promise<void> {
	const tracks = await loadTracks(Number(arg('limit') ?? 100));
	const pending: Promise<CoverageSample[]>[] = [];
	for (const track of tracks) {
		pending.push(measureTrack(track));
		await sleep(START_INTERVAL_MS);
	}
	const samples = (await Promise.all(pending)).flat();

	console.log(`tracks: ${tracks.length}`);
	console.table(summarizeCoverage(samples));
	for (const provider of arg('each') === undefined ? [] : PROVIDER_ORDER) {
		console.log(`only ${provider}: ${onlyFoundBy(samples, provider, PROVIDER_ORDER).length}`);
	}
	const out = arg('out');
	if (out) await writeFile(out, JSON.stringify(samples, null, '\t'));
}

main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});
