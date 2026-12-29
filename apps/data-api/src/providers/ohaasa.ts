import { KST_OFFSET_MS } from '@sirubot/utils/kst';
import { getLogger } from '../utils/logger.ts';
import { ZODIAC_MAP, type DailyHoroscope, type HoroscopeData } from './types.ts';

const logger = getLogger('ohaasa');

/** One ranking row of the asahi.co.jp horoscope feed. */
interface OhaasaDetailEntry {
	ranking_no: string;
	horoscope_st: string;
	horoscope_text: string;
}

const TVASAHI_ZODIAC_MAP: Record<string, string> = {
	ohitsuji: '01',
	ousi: '02',
	futako: '03',
	kani: '04',
	sisi: '05',
	otome: '06',
	tenbin: '07',
	sasori: '08',
	ite: '09',
	yagi: '10',
	mizugame: '11',
	uo: '12'
};

/** Japan shares the KST offset (UTC+9, no DST), so shift the instant and read UTC parts instead of parsing a locale string. */
function japanTime(now: Date = new Date()): Date {
	return new Date(now.getTime() + KST_OFFSET_MS);
}

function getHoroscopeDate(): Date {
	const japan = japanTime();
	if (japan.getUTCHours() < 7) japan.setUTCDate(japan.getUTCDate() - 1);
	return japan;
}

function isWeekendInJapan(): boolean {
	const day = getHoroscopeDate().getUTCDay();
	return day === 0 || day === 6;
}

export function getTodayDateString(): string {
	const japan = getHoroscopeDate();
	const year = japan.getUTCFullYear();
	const month = String(japan.getUTCMonth() + 1).padStart(2, '0');
	const day = String(japan.getUTCDate()).padStart(2, '0');
	return `${year}/${month}/${day}`;
}

function parseRanking(html: string): Record<string, number> {
	const ranking: Record<string, number> = {};
	const rankBoxMatch = html.match(/<ul[^>]*class="[^"]*rank-box[^"]*"[^>]*>([\s\S]*?)<\/ul>/i);
	if (rankBoxMatch) {
		const liRegex = /<li[^>]*>[\s\S]*?<a[^>]*data-label="([^"]+)"[^>]*>[\s\S]*?<\/li>/gi;
		let match: RegExpExecArray | null;
		let rank = 1;
		while ((match = liRegex.exec(rankBoxMatch[1])) !== null) {
			ranking[match[1]] = rank++;
		}
	}
	return ranking;
}

function parseTVAsahiHTML(html: string): HoroscopeData[] {
	const results: HoroscopeData[] = [];
	const ranking = parseRanking(html);

	for (const zodiacId of Object.keys(TVASAHI_ZODIAC_MAP)) {
		const code = TVASAHI_ZODIAC_MAP[zodiacId];
		if (!code) continue;
		const zodiac = ZODIAC_MAP[code];
		if (!zodiac) continue;

		const sectionMatch = html.match(
			new RegExp(
				`<div[^>]*class="seiza-box"[^>]*id="${zodiacId}"[^>]*>([\\s\\S]*?)(?=<div[^>]*class="seiza-box"|<\\/div>\\s*<\\/div>\\s*<!--\\s*seiza-area)`,
				'i'
			)
		);
		if (!sectionMatch) continue;
		const section = sectionMatch[1];

		let content = '';
		const readMatch = section.match(/<div[^>]*class="read-area"[^>]*>([\s\S]*?)<\/div>/i);
		if (readMatch) {
			const pMatch = readMatch[1].match(/<p[^>]*class="read"[^>]*>([\s\S]*?)<\/p>/i);
			if (pMatch) content = pMatch[1].replace(/<[^>]+>/g, '').trim();
		}

		const colorMatch = section.match(/<span[^>]*class="[^"]*lucky-color-txt[^"]*"[^>]*>[^<]*<\/span>：([^<]+)/i);
		const keyMatch = section.match(/<span[^>]*class="[^"]*key-txt[^"]*"[^>]*>[^<]*<\/span>：([^<]+)/i);

		results.push({
			rank: ranking[zodiacId] || parseInt(code, 10),
			zodiacCode: code,
			zodiac,
			content,
			lucky: `ラッキーカラー：${colorMatch ? colorMatch[1].trim() : ''} / 幸運のカギ：${keyMatch ? keyMatch[1].trim() : ''}`
		});
	}

	results.sort((a, b) => a.rank - b.rank);
	return results;
}

async function fetchWeekendHoroscope(): Promise<HoroscopeData[]> {
	const res = await fetch('https://www.tv-asahi.co.jp/goodmorning/uranai/', {
		headers: {
			'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
		},
		signal: AbortSignal.timeout(15_000)
	});
	if (!res.ok) throw new Error(`TV Asahi fetch failed: ${res.status}`);
	const parsed = parseTVAsahiHTML(await res.text());
	if (parsed.length === 0) throw new Error('Failed to parse TV Asahi horoscope data');
	return parsed;
}

function parseHoroscopeText(text: string): { content: string; lucky: string } {
	const parts = text.split('\t').filter((p) => p.trim());
	if (parts.length === 0) return { content: '', lucky: '' };
	return {
		content: parts.slice(0, -1).join(' '),
		lucky: parts[parts.length - 1]
	};
}

export async function fetchOhaasaRaw(): Promise<DailyHoroscope> {
	const todayStr = getTodayDateString();
	const todayCompact = todayStr.replace(/\//g, '');

	let parsed: HoroscopeData[] = [];
	let source: DailyHoroscope['source'] = 'ohaasa';
	let dateStr = todayStr;

	if (!isWeekendInJapan()) {
		try {
			const res = await fetch('https://www.asahi.co.jp/data/ohaasa2020/horoscope.json', {
				headers: { 'User-Agent': 'Mozilla/5.0' },
				signal: AbortSignal.timeout(10_000)
			});
			if (res.ok) {
				const rawData = await res.json();
				const item = Array.isArray(rawData) ? rawData[0] : rawData;
				if (item?.onair_date === todayCompact && Array.isArray(item.detail)) {
					dateStr = item.onair_date;
					parsed = (item.detail as OhaasaDetailEntry[])
						.sort((a, b) => parseInt(a.ranking_no, 10) - parseInt(b.ranking_no, 10))
						.map((d) => {
							const zodiacCode = d.horoscope_st;
							const { content, lucky } = parseHoroscopeText(d.horoscope_text);
							return {
								rank: parseInt(d.ranking_no, 10),
								zodiacCode,
								zodiac: ZODIAC_MAP[zodiacCode] ?? { jp: '', ko: '', en: '' },
								content,
								lucky
							};
						});
				}
			}
		} catch (error) {
			logger.warn('ohaasa fetch failed, fallback to tv-asahi', {
				error: String(error)
			});
		}
	}

	if (parsed.length === 0) {
		dateStr = todayStr;
		parsed = await fetchWeekendHoroscope();
		source = 'tv-asahi';
	}

	return { date: dateStr, source, translated: false, horoscopes: parsed };
}

export function ohaasaCacheKey(date: string): string {
	return `ohaasa:ko:${date.replace(/\//g, '')}`;
}
