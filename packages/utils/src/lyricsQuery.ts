import { displayMetadata, normalizeArtist, normalizeMetadata } from './trackIdentity.js';
import { splitNames } from './trackNames.js';

// data-api는 저장 키를 만들고 crawler는 가사를 찾아요. 두 쪽의 이름 규칙이 같아야 해서 여기 둬요.

export const STRIP_PARENS = /\(.*?\)|\[.*?\]/g;

export interface LyricsTrackQuery {
	title: string;
	artist: string;
	durationMs: number;
	sourceName?: string | null;
	videoId?: string | null;
}

export interface WantedTrack {
	/** 업로드 표기를 지우기 전 제목. 라이브나 커버 표시를 여기서 읽어요. */
	rawTitle: string;
	track: string;
	artist: string;
	durationMs: number;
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

const VERSION_PATTERNS: readonly (readonly [string, RegExp])[] = [
	['remix', /\bremix(?:ed)?\b|리믹스/iu],
	['live', /\blive\b|라이브|ライブ/iu],
	['acoustic', /\bacoustic\b|어쿠스틱/iu],
	['inst', /\binst(?:rumental)?\b|\bkaraoke\b|노래방|반주|カラオケ/iu],
	['cover', /\bcover(?:ed)?\b|커버|歌ってみた/iu],
	['fast', /\bsped?\s*up\b|\bspeed\s*up\b|\bnightcore\b|스페드\s*업/iu],
	['slow', /\bslowed\b/iu],
	['demo', /\bdemo\b|데모/iu],
	['japanese', /\bjapanese\s+ver|일본어\s*(?:ver|버전)/iu],
	['english', /\benglish\s+ver|영어\s*(?:ver|버전)/iu],
	['korean', /\bkorean\s+ver|한국어\s*(?:ver|버전)/iu],
	['chinese', /\bchinese\s+ver|중국어\s*(?:ver|버전)/iu]
];

export function versionTags(title: string): Set<string> {
	return new Set(VERSION_PATTERNS.filter(([, pattern]) => pattern.test(title)).map(([tag]) => tag));
}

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

function normalizeQuery(query: string): string {
	return query.replace(STRIP_PARENS, '').trim().toLowerCase();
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
