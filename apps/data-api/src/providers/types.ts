import type { LyricLine } from '@sirubot/utils/lrc';
import type { LyricsTiming } from './lyricsMatch.ts';

export type LyricsProvider = 'lrclib' | 'captions' | 'netease' | 'lrcmux';

export const ZODIAC_MAP: Record<string, { jp: string; ko: string; en: string }> = {
	'01': { jp: 'おひつじ座', ko: '양자리', en: 'Aries' },
	'02': { jp: 'おうし座', ko: '황소자리', en: 'Taurus' },
	'03': { jp: 'ふたご座', ko: '쌍둥이자리', en: 'Gemini' },
	'04': { jp: 'かに座', ko: '게자리', en: 'Cancer' },
	'05': { jp: 'しし座', ko: '사자자리', en: 'Leo' },
	'06': { jp: 'おとめ座', ko: '처녀자리', en: 'Virgo' },
	'07': { jp: 'てんびん座', ko: '천칭자리', en: 'Libra' },
	'08': { jp: 'さそり座', ko: '전갈자리', en: 'Scorpio' },
	'09': { jp: 'いて座', ko: '사수자리', en: 'Sagittarius' },
	'10': { jp: 'やぎ座', ko: '염소자리', en: 'Capricorn' },
	'11': { jp: 'みずがめ座', ko: '물병자리', en: 'Aquarius' },
	'12': { jp: 'うお座', ko: '물고기자리', en: 'Pisces' }
};

export interface HoroscopeData {
	rank: number;
	zodiacCode: string;
	zodiac: { jp: string; ko: string; en: string };
	content: string;
	lucky: string;
}

export interface DailyHoroscope {
	date: string;
	source: 'ohaasa' | 'tv-asahi';
	translated: boolean;
	horoscopes: HoroscopeData[];
}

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
