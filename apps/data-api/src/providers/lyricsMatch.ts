import { normalizeMetadata } from '@sirubot/utils/trackIdentity';
import { nameKey, soundSimilarity, swapWords } from './artistSound.ts';

/** exact는 실시간 가사로 써도 되는 길이, near는 더 나은 후보가 없을 때만, unknown은 길이를 몰라 싱크를 못 써요. */
export type LyricsTiming = 'exact' | 'near' | 'unknown';

export interface WantedTrack {
	/** 업로드 표기를 지우기 전 제목. 라이브나 커버 표시를 여기서 읽어요. */
	rawTitle: string;
	track: string;
	artist: string;
	durationMs: number;
}

export interface TrackCandidate {
	title: string;
	artist: string;
	durationMs: number;
}

const EXACT_MS = 3_000;
const NEAR_MS = 10_000;
/** 가수 표기가 달라 이름을 확인할 수 없을 때 대신 요구하는 길이 차이. 영어 제목은 흔해서 더 좁게 봐요. */
const UNVERIFIED_ARTIST_MS = { latinTitle: 1_000, otherTitle: 2_000 };
/** 한글과 영문 표기 97쌍에서 94%가 이 값을 넘었어요. 다른 가수끼리는 4%라서 제목과 길이도 함께 맞아야 해요. */
const SAME_SOUND = 0.5;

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

const REMASTER = /\s*[([]?\s*(?:\d{4}\s*)?(?:digital\s*)?remaster(?:ed)?(?:\s*\d{4})?(?:\s*ver(?:sion|\.)?)?\s*[)\]]?/giu;
const FEATURED = /\s*[([]\s*(?:feat|ft|prod|with)\b\.?[^)\]]*[)\]]|\s+(?:feat|ft)\.?\s.*$/giu;
const BRACKETED = /[([【（]([^)\]】）]*)[)\]】）]/gu;
const DASH_TAIL = /\s+[-–—]\s+([^-–—]+)$/u;

export function versionTags(title: string): Set<string> {
	return new Set(VERSION_PATTERNS.filter(([, pattern]) => pattern.test(title)).map(([tag]) => tag));
}

const compact = (text: string) => normalizeMetadata(text).replace(/\s+/g, '');
const numbers = (text: string) => (text.match(/\d+/g) ?? []).join(',');

function titleForms(title: string): { full: string; bare: string; inner: string[]; numbers: string } {
	let text = title.replace(REMASTER, ' ').replace(FEATURED, ' ');
	const tail = DASH_TAIL.exec(text)?.[1];
	if (tail && versionTags(tail).size > 0) text = text.replace(DASH_TAIL, ` (${tail})`);
	const inner = [...text.matchAll(BRACKETED)].map((match) => match[1]!).filter((part) => versionTags(part).size === 0);
	const bare = text.replace(BRACKETED, ' ');
	return {
		full: compact(text),
		bare: compact(bare),
		inner: inner.map(compact).filter((part) => part.length >= 2),
		numbers: numbers(`${bare} ${inner.join(' ')}`)
	};
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
	return a.size === b.size && [...a].every((item) => b.has(item));
}

export function titleMatches(wanted: string, candidate: string): boolean {
	const a = titleForms(wanted);
	const b = titleForms(candidate);
	if (!a.full || !b.full) return false;
	if (a.full === b.full) return true;
	// 리믹스는 만든 사람이 다르면 다른 곡이라 괄호 안까지 같아야 해요.
	if (versionTags(wanted).has('remix') || a.numbers !== b.numbers) return false;
	if (a.bare && a.bare === b.bare) return true;
	return b.inner.includes(a.bare) || a.inner.includes(b.bare);
}

const NAME_SEPARATOR = /\s*[,&;/、・×]\s*|\s+(?:x|and|feat\.?|ft\.?|with)\s+/iu;
const NON_LATIN = /[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const LATIN = /\p{Script=Latin}/u;
const SCRIPTS = [LATIN, /\p{Script=Hangul}/u, /[\p{Script=Hiragana}\p{Script=Katakana}]/u, /\p{Script=Han}/u];

function artistNames(artist: string): string[] {
	const parts = [artist, ...artist.split(NAME_SEPARATOR)];
	for (const part of [...parts]) {
		parts.push(part.replace(BRACKETED, ' '), ...[...part.matchAll(BRACKETED)].map((match) => match[1]!));
		// "이진아 LEE JIN AH"처럼 두 표기를 붙여 쓴 이름
		const words = part.split(/\s+/);
		if (NON_LATIN.test(part) && LATIN.test(part)) {
			parts.push(words.filter((word) => NON_LATIN.test(word)).join(' '), words.filter((word) => !NON_LATIN.test(word)).join(' '));
		}
	}
	return [...new Set(parts.map((part) => part.trim()))].filter((part) => nameKey(part));
}

const shareScript = (a: string, b: string) => SCRIPTS.some((script) => script.test(a) && script.test(b));

type ArtistMatch = 'same' | 'sounds-alike' | 'unknown' | 'different';

/** 글자가 겹치지 않는 표기(뉴진스, NewJeans)는 소리로 비교해요. 검정치마와 黑裙子처럼 소리도 다르면 알 수 없어요. */
export function matchArtist(wanted: string, candidate: string): ArtistMatch {
	const [names, others] = [artistNames(wanted), artistNames(candidate)];
	const keys = new Set(names.map(nameKey));
	if (others.some((name) => keys.has(nameKey(name)))) return 'same';
	const soundsAlike = names.some((name) =>
		others.some(
			(other) => !shareScript(name, other) && Math.max(soundSimilarity(name, other), soundSimilarity(swapWords(name), other)) >= SAME_SOUND
		)
	);
	if (soundsAlike) return 'sounds-alike';
	return shareScript(wanted, candidate) ? 'different' : 'unknown';
}

function artistToleranceMs(wanted: WantedTrack, candidate: TrackCandidate): number | null {
	switch (matchArtist(wanted.artist, candidate.artist)) {
		case 'same':
			return NEAR_MS;
		case 'sounds-alike':
			return EXACT_MS;
		case 'unknown':
			return NON_LATIN.test(wanted.track) ? UNVERIFIED_ARTIST_MS.otherTitle : UNVERIFIED_ARTIST_MS.latinTitle;
		case 'different':
			return null;
	}
}

/** 같은 곡이면 길이를 얼마나 믿을 수 있는지, 다른 곡이면 null. */
export function matchTrack(wanted: WantedTrack, candidate: TrackCandidate): LyricsTiming | null {
	if (!titleMatches(wanted.track, candidate.title)) return null;
	if (!sameSet(versionTags(wanted.rawTitle), versionTags(candidate.title))) return null;

	const tolerance = artistToleranceMs(wanted, candidate);
	if (tolerance === null) return null;
	const known = wanted.durationMs > 0 && candidate.durationMs > 0;
	if (!known) return tolerance === NEAR_MS ? 'unknown' : null;
	const delta = Math.abs(wanted.durationMs - candidate.durationMs);
	if (delta > tolerance) return null;
	return delta <= EXACT_MS ? 'exact' : 'near';
}
