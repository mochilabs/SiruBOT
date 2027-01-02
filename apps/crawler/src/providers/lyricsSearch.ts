import { CircuitBreaker } from '@sirubot/app-kit';
import type { CrawlerLyrics, LyricsProvider } from '@sirubot/utils/crawlerContract';
import { wantedTracks, type LyricsTrackQuery, type WantedTrack } from '@sirubot/utils/lyricsQuery';
import { getLogger } from '../utils/logger.ts';
import { fetchLrcmuxLyricsForTrack } from './lrcmuxLyrics.ts';
import { fetchLrclibLyrics } from './lyrics.ts';
import { matchArtist } from './lyricsMatch.ts';
import { LyricsHttpError, LyricsNotFoundError, toLrcTimestamp } from './lyricsShared.ts';
import { fetchNeteaseLyricsForTrack } from './neteaseLyrics.ts';
import { fetchCaptionLyrics } from './youtubeCaptions.ts';

const logger = getLogger('lyrics-search');

const HEAD_START_MS = 800;
const LATE_ANSWER_MS = 500;
const PROVIDER_TIMEOUT_MS = 5_000;
/** 두 번째 이름까지 찾느라 제공처 제한을 넘겨, 이미 찾은 가사를 버리지 않게 해요. */
const ALL_NAMES_TIMEOUT_MS = 4_500;
/** 대시보드는 10초, 봇은 15초면 포기해요. */
const TOTAL_TIMEOUT_MS = 7_000;
const FAILURES_BEFORE_REST = 3;
const REST_MS = 5 * 60_000;
const BLOCKED_REST_MS = 10 * 60_000;
const BLOCKED_STATUSES = new Set([401, 403, 429]);

/** 결과가 비슷하면 앞에 있는 곳을 골라요. */
export const PROVIDER_ORDER: readonly LyricsProvider[] = ['lrclib', 'captions', 'netease', 'lrcmux'];

let enabledProviders: ReadonlySet<LyricsProvider> = new Set(PROVIDER_ORDER);
export const lyricsBreaker = new CircuitBreaker(FAILURES_BEFORE_REST, REST_MS, getLogger('breaker'));

export function configureLyricsProviders(enabled: Record<LyricsProvider, boolean>): void {
	enabledProviders = new Set(PROVIDER_ORDER.filter((provider) => enabled[provider]));
}

export function enabledLyricsProviders(): LyricsProvider[] {
	return [...enabledProviders];
}

export function isLyricsProviderEnabled(provider: LyricsProvider): boolean {
	return enabledProviders.has(provider);
}

type Lookup = (signal: AbortSignal) => Promise<CrawlerLyrics | null>;
type NameLookup = (wanted: WantedTrack, signal: AbortSignal) => Promise<CrawlerLyrics | null>;

const artistVerified = (result: CrawlerLyrics, names: readonly WantedTrack[]) =>
	names.some(({ artist }) => ['same', 'sounds-alike'].includes(matchArtist(artist, result.artistName)));

/** 앞에 올수록 이 곡의 가사가 맞을 가능성이 높고 쓸모 있어요. */
function byRelevance(names: readonly WantedTrack[]) {
	const score = (result: CrawlerLyrics) =>
		(result.syncedLyrics ? 4 : 0) + (result.timing === 'exact' ? 2 : 0) + (artistVerified(result, names) ? 1 : 0);
	const delta = (result: CrawlerLyrics) => (result.durationSec ? Math.abs(result.durationSec * 1000 - names[0]!.durationMs) : Infinity);
	return (a: CrawlerLyrics, b: CrawlerLyrics): number =>
		score(b) - score(a) ||
		PROVIDER_ORDER.indexOf(a.provider!) - PROVIDER_ORDER.indexOf(b.provider!) ||
		(delta(a) === delta(b) ? 0 : delta(a) - delta(b));
}

/** 이름마다 찾아서 더 맞는 쪽을 골라요. 더 나아질 수 없는 결과가 나오면 나머지 이름은 묻지 않아요. */
async function searchByNames(names: readonly WantedTrack[], lookup: NameLookup, signal: AbortSignal): Promise<CrawlerLyrics | null> {
	const limited = AbortSignal.any([signal, AbortSignal.timeout(ALL_NAMES_TIMEOUT_MS)]);
	const found: CrawlerLyrics[] = [];
	for (const wanted of names) {
		try {
			const result = await lookup(wanted, limited);
			if (result) found.push(result);
		} catch (error) {
			if (found.length === 0) throw error;
			break;
		}
		if (found.some((result) => result.syncedLyrics && result.timing === 'exact' && artistVerified(result, names))) break;
	}
	return found.sort(byRelevance(names))[0] ?? null;
}

function rejectAfter(ms: number): { promise: Promise<never>; cancel: () => void } {
	let timer: NodeJS.Timeout;
	const promise = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`no answer in ${ms}ms`)), ms);
	});
	return { promise, cancel: () => clearTimeout(timer) };
}

class LyricsRace {
	public readonly found: CrawlerLyrics[] = [];
	public answered = 0;
	public failed = 0;
	public pending = 0;
	private readonly abort = new AbortController();
	private readonly deadline = Date.now() + TOTAL_TIMEOUT_MS;
	private wake: () => void = () => undefined;

	public constructor(private readonly names: readonly WantedTrack[]) {}

	public start(provider: LyricsProvider, lookup: Lookup): void {
		if (!isLyricsProviderEnabled(provider)) return;
		if (!lyricsBreaker.canAttempt(provider)) {
			this.failed++;
			return;
		}
		this.pending++;
		void this.run(provider, lookup).finally(() => {
			this.pending--;
			this.wake();
		});
	}

	private async run(provider: LyricsProvider, lookup: Lookup): Promise<void> {
		const timeout = rejectAfter(PROVIDER_TIMEOUT_MS);
		try {
			const result = await Promise.race([lookup(this.abort.signal), timeout.promise]);
			lyricsBreaker.recordSuccess(provider);
			this.answered++;
			if (result) this.found.push(result);
		} catch (error) {
			// 다른 곳에서 찾아서 우리가 끊은 요청은 실패가 아니에요.
			if (this.abort.signal.aborted) {
				lyricsBreaker.releaseProbe(provider);
				return;
			}
			this.failed++;
			logger.debug(`${provider} failed: ${String(error)}`);
			if (error instanceof LyricsHttpError && BLOCKED_STATUSES.has(error.status)) {
				lyricsBreaker.trip(provider, error.retryAfterMs ?? BLOCKED_REST_MS);
			} else lyricsBreaker.recordFailure(provider);
		} finally {
			timeout.cancel();
		}
	}

	public get hasExactSync(): boolean {
		return this.found.some((result) => result.syncedLyrics && result.timing === 'exact');
	}

	public async until(done: () => boolean, maxMs: number): Promise<void> {
		const limit = Math.min(maxMs, this.deadline - Date.now());
		if (done() || limit <= 0) return;
		await new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, limit);
			this.wake = () => {
				if (!done()) return;
				clearTimeout(timer);
				resolve();
			};
		});
	}

	public finish(): CrawlerLyrics {
		const complete = this.failed === 0 && this.pending === 0;
		this.abort.abort();
		const best = this.found.sort(byRelevance(this.names))[0];
		if (best) return { ...best, complete };
		if (this.answered === 0) throw new Error('every lyrics provider failed');
		throw new LyricsNotFoundError(complete);
	}
}

// 자막은 프록시를 거쳐서, 끊으면 그 길이 고장 난 것으로 세어져요. 끊지 않고 늦은 결과만 버려요.
async function fetchCaptions(videoId: string, wanted: WantedTrack, uploader: string): Promise<CrawlerLyrics | null> {
	const outcome = await fetchCaptionLyrics(videoId);
	if (outcome.status === 'error') throw new Error('caption lookup failed');
	if (outcome.status === 'none') return null;
	const { lines, koreanByLine } = outcome.captions;
	return {
		trackName: wanted.track,
		artistName: wanted.artist || uploader,
		plainLyrics: lines.map((line) => line.text).join('\n'),
		syncedLyrics: lines.map((line) => `${toLrcTimestamp(line.startMs)}${line.text}`).join('\n'),
		durationSec: wanted.durationMs > 0 ? Math.round(wanted.durationMs / 1000) : null,
		hasWordSync: false,
		wordSync: null,
		matchKind: 'captions',
		provider: 'captions',
		// 그 영상에 달린 자막이라 길이를 비교하지 않아요.
		timing: 'exact',
		captionTranslation: koreanByLine
	};
}

/** 제공처 한 곳에만 물어요. 측정 스크립트에서 써요. */
export async function fetchLyricsFrom(provider: LyricsProvider, query: LyricsTrackQuery, signal: AbortSignal): Promise<CrawlerLyrics | null> {
	const names = wantedTracks(query);
	switch (provider) {
		case 'lrclib':
			return searchByNames(names, fetchLrclibLyrics, signal);
		case 'captions':
			return query.videoId ? fetchCaptions(query.videoId, names[0], query.artist) : null;
		case 'netease':
			return searchByNames(names, fetchNeteaseLyricsForTrack, signal);
		case 'lrcmux':
			return searchByNames(names, fetchLrcmuxLyricsForTrack, signal);
	}
}

/** LRCLIB에 먼저 묻고, 늦거나 없으면 나머지에 한꺼번에 물어요. */
export async function fetchLyricsForTrack(query: LyricsTrackQuery): Promise<CrawlerLyrics> {
	const names = wantedTracks(query);
	const race = new LyricsRace(names);

	race.start('lrclib', (signal) => searchByNames(names, fetchLrclibLyrics, signal));
	await race.until(() => race.hasExactSync || race.pending === 0, HEAD_START_MS);
	if (race.hasExactSync) return race.finish();

	const { videoId } = query;
	if (videoId) race.start('captions', () => fetchCaptions(videoId, names[0], query.artist));
	race.start('netease', (signal) => searchByNames(names, fetchNeteaseLyricsForTrack, signal));
	race.start('lrcmux', (signal) => searchByNames(names, fetchLrcmuxLyricsForTrack, signal));
	await race.until(() => race.hasExactSync || race.pending === 0, TOTAL_TIMEOUT_MS);
	await race.until(() => race.pending === 0, LATE_ANSWER_MS);
	return race.finish();
}
