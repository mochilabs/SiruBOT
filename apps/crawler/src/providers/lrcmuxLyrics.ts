import type { CrawlerLyrics } from '@sirubot/utils/crawlerContract';
import type { WantedTrack } from '@sirubot/utils/lyricsQuery';
import { matchTrack } from './lyricsMatch.ts';
import { CREDIT_PATTERN, fetchLyricsJson, timingOf, toLrcTimestamp, withTiming } from './lyricsShared.ts';

const LRCMUX_API = 'https://api.lrcmux.dev/get';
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
export async function fetchLrcmuxLyricsForTrack(wanted: WantedTrack, signal?: AbortSignal): Promise<CrawlerLyrics | null> {
	if (!wanted.track || !wanted.artist) return null;
	const url = `${LRCMUX_API}?artist=${encodeURIComponent(wanted.artist)}&title=${encodeURIComponent(wanted.track)}&format=json&level=line`;
	const data = await fetchLyricsJson<LrcmuxResponse>(url, HEADERS, signal);
	const lines = data?.lines ?? [];
	if (lines.length < 2) return null;

	const title = data?.track?.title?.trim() ?? '';
	const artist = data?.track?.artist?.trim() ?? '';
	const timing = matchTrack(wanted, { title, artist, durationMs: (data?.track?.duration ?? 0) * 1000 });
	if (!timing) return null;

	const timed = stripLeadingCredits(lines.filter((l) => typeof l.start === 'number' && Number.isFinite(l.start) && l.text.trim()));
	if (timed.length < 2) return null;

	const syncedLyrics = timed.map((l) => `${toLrcTimestamp(l.start)}${l.text.trim()}`).join('\n');
	return withTiming(
		{
			trackName: title,
			artistName: artist || wanted.artist,
			plainLyrics: timed.map((l) => l.text.trim()).join('\n'),
			syncedLyrics,
			durationSec: data?.track?.duration ?? null,
			hasWordSync: false,
			wordSync: null,
			matchKind: 'lrcmux',
			provider: 'lrcmux'
		},
		timingOf(timing, syncedLyrics, wanted.durationMs)
	);
}
