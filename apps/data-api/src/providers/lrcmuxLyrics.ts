import { normalizeArtist, normalizeTitle } from '@sirubot/utils/trackIdentity';
import type { LyricsResult } from './types.ts';

const LRCMUX_API = 'https://api.lrcmux.dev/get';
const TIMEOUT_MS = 10_000;
const HEADERS = { 'User-Agent': 'SiruBOT/1.0 (https://github.com/mochilabs/SiruBOT)' };

interface LrcmuxLine {
	text: string;
	start: number;
	end?: number;
}

interface LrcmuxResponse {
	track?: { title?: string; artist?: string; duration?: number };
	lines?: LrcmuxLine[];
}

function pad(n: number, width = 2): string {
	return String(n).padStart(width, '0');
}

function toLrcTimestamp(ms: number): string {
	const total = Math.max(0, Math.round(ms / 10));
	return `[${pad(Math.floor(total / 6000))}:${pad(Math.floor(total / 100) % 60)}.${pad(total % 100)}]`;
}

function artistMatches(name: string, wanted: string): boolean {
	const a = normalizeArtist(name);
	const b = normalizeArtist(wanted);
	if (!a || !b) return false;
	return a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)));
}

const CREDIT_PATTERN =
	/词|曲|编曲|作词|作曲|制作|演唱|混音|母带|和声|录音|翻唱|提供|出品|发行|作詞|作曲|編曲|Lyrics|Composer|Composed|Written|Produced|Arranged|Producer|Mixed|Mastered/;

/** 첫 실제 가사가 나오기 전까지 크레딧·커버 안내 줄을 버려요. */
function stripLeadingCredits(lines: LrcmuxLine[]): LrcmuxLine[] {
	const out: LrcmuxLine[] = [];
	let started = false;
	for (const line of lines) {
		const text = line.text.trim();
		if (!text) continue;
		if (!started && CREDIT_PATTERN.test(text)) continue;
		started = true;
		out.push(line);
	}
	return out;
}

/** Lrcmux가 Musixmatch/KuGou/Deezer에서 집계한 라인 싱크(LRC)를 가져와요. 무료·인증 불필요. */
export async function fetchLrcmuxLyricsForTrack(cleaned: { track: string; artist: string }): Promise<LyricsResult | null> {
	if (!cleaned.track) return null;
	const url = `${LRCMUX_API}?artist=${encodeURIComponent(cleaned.artist)}&title=${encodeURIComponent(cleaned.track)}&format=json&level=line`;
	const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!res.ok) throw new Error(`lrcmux failed: ${res.status}`);
	const data = (await res.json()) as LrcmuxResponse;
	const lines = data.lines ?? [];
	if (lines.length < 2) return null;

	const title = data.track?.title?.trim() ?? '';
	const artist = data.track?.artist?.trim() ?? '';
	if (!title || normalizeTitle(title) !== normalizeTitle(cleaned.track)) return null;
	if (cleaned.artist && artist && !artistMatches(artist, cleaned.artist)) return null;

	const timed = stripLeadingCredits(lines.filter((l) => typeof l.start === 'number' && Number.isFinite(l.start) && l.text.trim()));
	if (timed.length < 2) return null;

	return {
		trackName: title,
		artistName: artist || cleaned.artist,
		plainLyrics: timed.map((l) => l.text.trim()).join('\n'),
		syncedLyrics: timed.map((l) => `${toLrcTimestamp(l.start)}${l.text.trim()}`).join('\n'),
		durationSec: data.track?.duration ?? null,
		hasWordSync: false,
		wordSync: null,
		matchKind: 'lrcmux'
	};
}
