import { setTimeout as sleep } from 'node:timers/promises';
import { parseLrc } from '@sirubot/utils/lrc';
import type { LyricsTiming } from './lyricsMatch.ts';
import type { LyricsResult } from './types.ts';

const REQUEST_TIMEOUT_MS = 4_000;
/** LRCLIB는 몰리면 1초 뒤에 다시 오라고 해요. 이 안이면 포기하지 않고 기다려요. */
const MAX_RETRY_WAIT_MS = 1_500;

export class LyricsNotFoundError extends Error {
	/** complete가 false면 답하지 못한 제공처가 있어서, 나중에 다시 찾으면 나올 수 있어요. */
	public constructor(public readonly complete = true) {
		super('lyrics not found');
		this.name = 'LyricsNotFoundError';
	}
}

export class LyricsHttpError extends Error {
	public constructor(
		host: string,
		public readonly status: number,
		public readonly retryAfterMs: number | null
	) {
		super(`${host} failed: ${status}`);
		this.name = 'LyricsHttpError';
	}
}

function retryAfterMs(res: Response): number | null {
	const seconds = Number(res.headers.get('retry-after') ?? '');
	return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

/** 404는 "가사 없음"이라 null이에요. */
export async function fetchLyricsJson<T>(url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<T | null> {
	const request = () => {
		const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
		return fetch(url, { headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
	};
	let res = await request();
	const waitMs = res.status === 429 ? retryAfterMs(res) : null;
	if (waitMs !== null && waitMs <= MAX_RETRY_WAIT_MS) {
		await sleep(waitMs, undefined, { signal });
		res = await request();
	}
	if (res.status === 404) return null;
	if (!res.ok) throw new LyricsHttpError(new URL(url).host, res.status, retryAfterMs(res));
	return (await res.json()) as T;
}

/** 끝소리나 반올림으로 생기는 차이 */
const OVERRUN_TOLERANCE_MS = 3_000;

/** 긴 버전의 가사가 짧은 버전의 길이로 올라온 경우가 있어서, 곡이 끝난 뒤에도 줄이 남으면 따라가지 않게 near로 낮춰요. */
export function timingOf(timing: LyricsTiming, syncedLyrics: string | null | undefined, durationMs: number): LyricsTiming {
	if (timing !== 'exact' || !syncedLyrics) return timing;
	const lastLine = parseLrc(syncedLyrics).findLast((line) => line.text);
	return lastLine && lastLine.startMs > durationMs + OVERRUN_TOLERANCE_MS ? 'near' : timing;
}

/** 길이를 모르면 싱크가 맞는지 알 수 없어서 글만 남겨요. */
export function withTiming(result: LyricsResult, timing: LyricsTiming): LyricsResult | null {
	if (timing !== 'unknown') return { ...result, timing };
	return result.plainLyrics ? { ...result, syncedLyrics: null, hasWordSync: false, wordSync: null, timing } : null;
}

export const CREDIT_PATTERN =
	/词|曲|编曲|作词|作曲|制作|演唱|混音|母带|和声|录音|翻唱|提供|出品|发行|作詞|作曲|編曲|Lyrics|Composer|Composed|Written|Produced|Arranged|Producer|Mixed|Mastered/;

function pad(n: number, width = 2): string {
	return String(n).padStart(width, '0');
}

export function toLrcTimestamp(ms: number): string {
	const total = Math.max(0, Math.round(ms / 10));
	return `[${pad(Math.floor(total / 6000))}:${pad(Math.floor(total / 100) % 60)}.${pad(total % 100)}]`;
}
