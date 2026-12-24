import { CircuitBreaker } from '../utils/breaker.ts';
import { getLogger } from '../utils/logger.ts';
import { fetchLrcmuxLyricsForTrack } from './lrcmuxLyrics.ts';
import { fetchLrclibLyrics, wantedTrack, type LyricsTrackQuery } from './lyrics.ts';
import type { WantedTrack } from './lyricsMatch.ts';
import { LyricsHttpError, LyricsNotFoundError, toLrcTimestamp } from './lyricsShared.ts';
import { fetchNeteaseLyricsForTrack } from './neteaseLyrics.ts';
import type { LyricsProvider, LyricsResult } from './types.ts';
import { fetchCaptionLyrics } from './youtubeCaptions.ts';

const logger = getLogger('lyrics-search');

const HEAD_START_MS = 800;
const LATE_ANSWER_MS = 500;
const PROVIDER_TIMEOUT_MS = 5_000;
/** 대시보드는 10초, 봇은 15초면 포기해요. */
const TOTAL_TIMEOUT_MS = 7_000;
const FAILURES_BEFORE_REST = 3;
const REST_MS = 5 * 60_000;
const BLOCKED_REST_MS = 10 * 60_000;
const BLOCKED_STATUSES = new Set([401, 403, 429]);

/** 결과가 비슷하면 앞에 있는 곳을 골라요. */
export const PROVIDER_ORDER: readonly LyricsProvider[] = ['lrclib', 'captions', 'netease', 'lrcmux'];

let enabledProviders: ReadonlySet<LyricsProvider> = new Set(PROVIDER_ORDER);
export const lyricsBreaker = new CircuitBreaker(FAILURES_BEFORE_REST, REST_MS);

export function configureLyricsProviders(enabled: Record<LyricsProvider, boolean>): void {
	enabledProviders = new Set(PROVIDER_ORDER.filter((provider) => enabled[provider]));
}

export function isLyricsProviderEnabled(provider: LyricsProvider): boolean {
	return enabledProviders.has(provider);
}

type Lookup = (signal: AbortSignal) => Promise<LyricsResult | null>;

function rejectAfter(ms: number): { promise: Promise<never>; cancel: () => void } {
	let timer: NodeJS.Timeout;
	const promise = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`no answer in ${ms}ms`)), ms);
	});
	return { promise, cancel: () => clearTimeout(timer) };
}

class LyricsRace {
	public readonly found: LyricsResult[] = [];
	public answered = 0;
	public failed = 0;
	public pending = 0;
	private readonly abort = new AbortController();
	private readonly deadline = Date.now() + TOTAL_TIMEOUT_MS;
	private wake: () => void = () => undefined;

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

	public finish(): LyricsResult {
		const complete = this.failed === 0 && this.pending === 0;
		this.abort.abort();
		const best = this.found.sort(compareResults)[0];
		if (best) return { ...best, complete };
		if (this.answered === 0) throw new Error('every lyrics provider failed');
		throw new LyricsNotFoundError(complete);
	}
}

function compareResults(a: LyricsResult, b: LyricsResult): number {
	const score = (result: LyricsResult) => (result.syncedLyrics ? 2 : 0) + (result.timing === 'exact' ? 1 : 0);
	return score(b) - score(a) || PROVIDER_ORDER.indexOf(a.provider!) - PROVIDER_ORDER.indexOf(b.provider!);
}

// 자막은 프록시를 거쳐서, 끊으면 그 길이 고장 난 것으로 세어져요. 끊지 않고 늦은 결과만 버려요.
async function fetchCaptions(videoId: string, wanted: WantedTrack): Promise<LyricsResult | null> {
	const outcome = await fetchCaptionLyrics(videoId);
	if (outcome.status === 'error') throw new Error('caption lookup failed');
	if (outcome.status === 'none') return null;
	const { lines, koreanByLine } = outcome.captions;
	return {
		trackName: wanted.track,
		artistName: wanted.artist,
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
export async function fetchLyricsFrom(provider: LyricsProvider, query: LyricsTrackQuery, signal: AbortSignal): Promise<LyricsResult | null> {
	const wanted = wantedTrack(query);
	switch (provider) {
		case 'lrclib':
			return fetchLrclibLyrics(wanted, signal);
		case 'captions':
			return query.videoId ? fetchCaptions(query.videoId, wanted) : null;
		case 'netease':
			return fetchNeteaseLyricsForTrack(wanted, signal);
		case 'lrcmux':
			return fetchLrcmuxLyricsForTrack(wanted, signal);
	}
}

/** LRCLIB에 먼저 묻고, 늦거나 없으면 나머지에 한꺼번에 물어요. */
export async function fetchLyricsForTrack(query: LyricsTrackQuery): Promise<LyricsResult> {
	const wanted = wantedTrack(query);
	const race = new LyricsRace();

	race.start('lrclib', (signal) => fetchLrclibLyrics(wanted, signal));
	await race.until(() => race.hasExactSync || race.pending === 0, HEAD_START_MS);
	if (race.hasExactSync) return race.finish();

	const { videoId } = query;
	if (videoId) race.start('captions', () => fetchCaptions(videoId, wanted));
	race.start('netease', (signal) => fetchNeteaseLyricsForTrack(wanted, signal));
	race.start('lrcmux', (signal) => fetchLrcmuxLyricsForTrack(wanted, signal));
	await race.until(() => race.hasExactSync || race.pending === 0, TOTAL_TIMEOUT_MS);
	await race.until(() => race.pending === 0, LATE_ANSWER_MS);
	return race.finish();
}
