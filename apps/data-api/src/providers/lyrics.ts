import { load as loadYaml } from 'js-yaml';
import type { LyricLine, LyricWord } from '@sirubot/utils/lrc';
import { displayMetadata, normalizeArtist, normalizeMetadata } from '@sirubot/utils/trackIdentity';
import { splitNames } from '@sirubot/utils/trackNames';
import type { LyricsResult } from './types.ts';
import { fetchNeteaseLyrics } from './neteaseLyrics.ts';
import { matchTrack, versionTags, type LyricsTiming, type WantedTrack } from './lyricsMatch.ts';
import { fetchLyricsJson, LyricsNotFoundError, timingOf, withTiming } from './lyricsShared.ts';

const LRCLIB_API = 'https://lrclib.net/api';
const HEADERS = { 'User-Agent': 'SiruBOT/1.0' };
const MAX_LYRICSFILE_CHARS = 400_000;

const STRIP_PARENS = /\(.*?\)|\[.*?\]/g;

function normalizeQuery(query: string): string {
	return query.replace(STRIP_PARENS, '').trim().toLowerCase();
}

export interface LyricsTrackQuery {
	title: string;
	artist: string;
	durationMs: number;
	sourceName?: string | null;
	videoId?: string | null;
}

interface LrclibTrack {
	id?: number;
	trackName?: string | null;
	artistName?: string | null;
	duration?: number | null;
	instrumental?: boolean;
	hasWordSync?: boolean;
	plainLyrics?: string | null;
	syncedLyrics?: string | null;
	lyricsfile?: string | null;
}

const NOISE_WORDS = String.raw`official|mv|m\/v|music\s+video|video|audio|lyrics?|visualizer|performance|live\s+clip|teaser|가사|뮤직\s*비디오|공식|해석|hd|4k|1080p`;
// Avoid \b since it fails next to Hangul/Kana (e.g. 【공식】).
const NOISE_BRACKET = new RegExp(String.raw`\s*[\[(【][^\])】]*(?<![\p{L}\p{N}])(?:${NOISE_WORDS})(?![\p{L}\p{N}])[^\])】]*[\])】]`, 'giu');
const NOISE_TAIL = new RegExp(
	String.raw`\s+(?:official\s+)?(?:music\s+video|mv|m\/v|lyric\s+video|lyrics?\s+video|audio|video|visualizer)\s*$`,
	'iu'
);
const QUOTE_PAIRS: Array<[string, string]> = [
	["'", "'"],
	['"', '"'],
	['‘', '’'],
	['“', '”'],
	['「', '」'],
	['『', '』']
];

function stripEnclosingQuotes(text: string): string {
	const trimmed = text.trim();
	for (const [open, close] of QUOTE_PAIRS) {
		if (trimmed.length > 2 && trimmed.startsWith(open) && trimmed.endsWith(close)) return trimmed.slice(open.length, -close.length).trim();
	}
	return trimmed;
}

export function cleanLyricsTerms(input: { title: string; artist: string; sourceName?: string | null }): { track: string; artist: string } {
	const meta = displayMetadata({ title: input.title, author: input.artist, sourceName: input.sourceName });
	const artist = meta.artist.replace(/\s+/g, ' ').trim();
	let title = meta.title.replace(NOISE_BRACKET, ' ').replace(/\s+/g, ' ').trim();
	title = title.replace(NOISE_TAIL, '').trim();

	const artistNorm = normalizeArtist(artist);
	if (artistNorm.length >= 2) {
		const prefix = new RegExp(`^${artist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:[(\\[][^)\\]]*[)\\]])?\\s*[-–—:]?\\s*`, 'iu');
		const stripped = title.replace(prefix, '').trim();
		if (stripped && stripped !== title) title = stripped;
	}
	title = stripEnclosingQuotes(title.replace(NOISE_TAIL, '').trim());
	return { track: title || meta.title, artist };
}

const lrclibJson = <T>(path: string, signal?: AbortSignal) => fetchLyricsJson<T>(`${LRCLIB_API}${path}`, HEADERS, signal);

const nameKey = ({ track, artist }: { track: string; artist: string }) => `${normalizeMetadata(artist)}|${normalizeMetadata(track)}`;

/** 찾아볼 이름이에요. 유튜브 곡은 영상 제목에서 나눈 이름을 먼저, 제목과 채널을 다듬은 이름을 다음에 써요. */
export function wantedTracks(query: LyricsTrackQuery): [WantedTrack, ...WantedTrack[]] {
	const wanted = (names: { track: string; artist: string }): WantedTrack => ({ ...names, rawTitle: query.title, durationMs: query.durationMs });
	const cleaned = cleanLyricsTerms(query);
	if (!query.sourceName?.startsWith('youtube')) return [wanted(cleaned)];
	const { title, artist } = splitNames({ title: query.title, author: query.artist, sourceName: query.sourceName });
	const split = { track: title, artist: artist ?? '' };
	return nameKey(split) === nameKey(cleaned) ? [wanted(cleaned)] : [wanted(split), wanted(cleaned)];
}

export function parseLyricsfileWords(yaml: string | null | undefined): LyricLine[] | null {
	if (!yaml || yaml.length > MAX_LYRICSFILE_CHARS) return null;
	let doc: unknown;
	try {
		doc = loadYaml(yaml);
	} catch {
		return null;
	}
	const rawLines = (doc as { lines?: unknown } | null)?.lines;
	if (!Array.isArray(rawLines)) return null;

	const lines: LyricLine[] = [];
	let hasWords = false;
	for (const raw of rawLines) {
		if (!raw || typeof raw !== 'object') continue;
		const line = raw as { text?: unknown; start_ms?: unknown; end_ms?: unknown; words?: unknown };
		if (typeof line.start_ms !== 'number' || !Number.isFinite(line.start_ms)) continue;
		const words: LyricWord[] = [];
		if (Array.isArray(line.words)) {
			for (const w of line.words) {
				const word = w as { text?: unknown; start_ms?: unknown } | null;
				if (typeof word?.text === 'string' && typeof word.start_ms === 'number' && Number.isFinite(word.start_ms)) {
					words.push({ startMs: word.start_ms, text: word.text });
				}
			}
		}
		const text = typeof line.text === 'string' ? line.text : words.map((w) => w.text).join('');
		const entry: LyricLine = { startMs: line.start_ms, text: text.trim(), endMs: typeof line.end_ms === 'number' ? line.end_ms : null };
		if (words.length > 0) {
			entry.words = words.sort((a, b) => a.startMs - b.startMs);
			hasWords = true;
		}
		lines.push(entry);
	}
	if (!hasWords) return null;
	return lines.sort((a, b) => a.startMs - b.startMs);
}

function pickBestCandidate(candidates: LrclibTrack[], wanted: WantedTrack): { track: LrclibTrack; timing: LyricsTiming } | null {
	const score = ({ track, timing }: { track: LrclibTrack; timing: LyricsTiming }) =>
		(track.syncedLyrics && timing !== 'unknown' ? 8 : 0) + (timing === 'exact' ? 4 : 0) + (track.hasWordSync && track.lyricsfile ? 2 : 0);
	const delta = (track: LrclibTrack) => Math.abs(wanted.durationMs - (track.duration ?? 0) * 1000);
	const matching = candidates.flatMap((track) => {
		if (track.instrumental || !(track.syncedLyrics || track.plainLyrics)) return [];
		const timing = matchTrack(wanted, {
			title: track.trackName ?? '',
			artist: track.artistName ?? '',
			durationMs: (track.duration ?? 0) * 1000
		});
		return timing ? [{ track, timing: timingOf(timing, track.syncedLyrics, wanted.durationMs) }] : [];
	});
	return matching.sort((a, b) => score(b) - score(a) || delta(a.track) - delta(b.track))[0] ?? null;
}

function toResult(track: LrclibTrack, matchKind: NonNullable<LyricsResult['matchKind']>): LyricsResult {
	const wordSync = track.hasWordSync ? parseLyricsfileWords(track.lyricsfile) : null;
	return {
		trackName: track.trackName ?? '',
		artistName: track.artistName ?? '',
		plainLyrics: track.plainLyrics ?? null,
		syncedLyrics: track.syncedLyrics ?? null,
		durationSec: track.duration ?? null,
		hasWordSync: wordSync !== null,
		wordSync,
		matchKind,
		provider: 'lrclib'
	};
}

function bestResult(candidates: LrclibTrack[], wanted: WantedTrack, matchKind: NonNullable<LyricsResult['matchKind']>): LyricsResult | null {
	const best = pickBestCandidate(candidates, wanted);
	return best && withTiming(toResult(best.track, matchKind), best.timing);
}

async function fetchLrclibExact(wanted: WantedTrack, signal?: AbortSignal): Promise<LyricsResult | null> {
	if (!wanted.track || !wanted.artist) return null;
	const params = new URLSearchParams({ track_name: wanted.track, artist_name: wanted.artist });
	if (wanted.durationMs >= 1000) params.set('duration', String(Math.round(wanted.durationMs / 1000)));
	const track = await lrclibJson<LrclibTrack>(`/get?${params}`, signal);
	return track ? bestResult([track], wanted, 'get') : null;
}

/** 가수 표기가 달라 못 찾으면 가수를 빼고 한 번 더 찾아요. */
async function fetchLrclibSearch(wanted: WantedTrack, signal?: AbortSignal): Promise<LyricsResult | null> {
	if (!wanted.track) return null;
	if (wanted.artist) {
		const params = new URLSearchParams({ track_name: wanted.track, artist_name: wanted.artist });
		const found = bestResult((await lrclibJson<LrclibTrack[]>(`/search?${params}`, signal)) ?? [], wanted, 'search');
		if (found) return found;
	}
	const params = new URLSearchParams({ track_name: wanted.track });
	return bestResult((await lrclibJson<LrclibTrack[]>(`/search?${params}`, signal)) ?? [], wanted, 'query');
}

/** 요청이 몰리면 429를 주는 곳이라 두 주소에 동시에 묻지 않아요. */
export async function fetchLrclibLyrics(wanted: WantedTrack, signal?: AbortSignal): Promise<LyricsResult | null> {
	const exact = await fetchLrclibExact(wanted, signal);
	if (exact?.syncedLyrics && exact.timing === 'exact') return exact;
	const searched = await fetchLrclibSearch(wanted, signal);
	return searched?.syncedLyrics || !exact?.syncedLyrics ? (searched ?? exact) : exact;
}

/** 사용자가 직접 검색했을 때만 써요. 같은 곡인지 확인하지 않아요. */
export async function fetchLyrics(query: string): Promise<LyricsResult> {
	const q = query.replace(STRIP_PARENS, '').trim();
	if (!q) throw new LyricsNotFoundError();
	const lrclib = await lrclibJson<LrclibTrack[]>(`/search?q=${encodeURIComponent(q)}`).then(
		(tracks) => ({ ok: true, track: (tracks ?? []).find((t) => t.plainLyrics || t.syncedLyrics) }),
		() => ({ ok: false, track: undefined })
	);
	const found = lrclib.track ? toResult(lrclib.track, 'query') : null;
	if (found?.syncedLyrics) return found;
	// LRCLIB가 평문만 주면 싱크를 가진 Netease를 먼저 시도해요.
	const netease = await fetchNeteaseLyrics(q).then(
		(result) => ({ ok: true, result }),
		() => ({ ok: false, result: null })
	);
	const complete = lrclib.ok && netease.ok;
	if (netease.result?.syncedLyrics) return netease.result;
	if (found) return { ...found, complete };
	if (netease.result) return { ...netease.result, complete };
	if (!lrclib.ok && !netease.ok) throw new Error('lyrics search failed');
	throw new LyricsNotFoundError(complete);
}

/** 3: 원문, 발음, 번역을 한 줄로 붙이던 결과를 버려요 */
const CAPTION_RULES_VERSION = 3;

/** 곡 맞추기 규칙, 제목 나누기, 가수 비교를 바꾸면 올려요. */
const MATCH_RULES_VERSION = 7;

export function lyricsCacheKey(query: string): string {
	return `dataapi:v2:lyrics:${normalizeQuery(query)}`;
}

export function lyricsTrackCacheKey(query: LyricsTrackQuery): string {
	const names = wantedTracks(query).map(nameKey).join('|');
	const bucket = Math.round(query.durationMs / 5000);
	// 원곡과 라이브, 리믹스가 같은 칸을 쓰지 않게 괄호 안 글자와 버전 표시를 남겨요.
	const versions = [...versionTags(query.title)].sort().join(',');
	const base = `dataapi:v${MATCH_RULES_VERSION}:lyrics-track:${names}|${versions}|${bucket}`;
	return query.videoId ? `${base}|${query.videoId}|c${CAPTION_RULES_VERSION}` : base;
}
