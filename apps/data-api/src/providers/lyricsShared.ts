import { normalizeArtist } from '@sirubot/utils/trackIdentity';

export const CREDIT_PATTERN =
	/词|曲|编曲|作词|作曲|制作|演唱|混音|母带|和声|录音|翻唱|提供|出品|发行|作詞|作曲|編曲|Lyrics|Composer|Composed|Written|Produced|Arranged|Producer|Mixed|Mastered/;

export function artistMatches(candidate: string, wanted: string): boolean {
	const a = normalizeArtist(candidate);
	const b = normalizeArtist(wanted);
	if (!a || !b) return false;
	return a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)));
}

function pad(n: number, width = 2): string {
	return String(n).padStart(width, '0');
}

export function toLrcTimestamp(ms: number): string {
	const total = Math.max(0, Math.round(ms / 10));
	return `[${pad(Math.floor(total / 6000))}:${pad(Math.floor(total / 100) % 60)}.${pad(total % 100)}]`;
}
