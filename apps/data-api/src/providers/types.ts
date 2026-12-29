import type { LyricLine } from '@sirubot/utils/lrc';
import type { LyricsTiming } from './lyricsMatch.ts';

export { ZODIAC_MAP, type DailyHoroscope, type HoroscopeData } from '@sirubot/utils/dataApiContract';

export type LyricsProvider = 'lrclib' | 'captions' | 'netease' | 'lrcmux';

export interface LyricsResult {
	trackName: string;
	artistName: string;
	plainLyrics: string | null;
	syncedLyrics: string | null;
	durationSec?: number | null;
	hasWordSync?: boolean;
	wordSync?: LyricLine[] | null;
	matchKind?: 'get' | 'search' | 'query' | 'captions' | 'netease' | 'lrcmux';
	captionTranslation?: Record<string, string> | null;
	provider?: LyricsProvider;
	timing?: LyricsTiming;
	/** 답하지 못한 제공처가 있으면 false. 저장 기간을 짧게 잡아요. */
	complete?: boolean;
	translation?: { status: 'ready' | 'pending' | 'none'; lines: Record<string, string> | null };
}
