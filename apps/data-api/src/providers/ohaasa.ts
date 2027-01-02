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

		const colorMatch = section.match(/<span[^>]*class="[^"]*lucky-color-txt[^"]*"[^>]*>[^<]*<\/span>\s*[:：]\s*([^<]+)/i);
		const keyMatch = section.match(/<span[^>]*class="[^"]*key-txt[^"]*"[^>]*>[^<]*<\/span>\s*[:：]\s*([^<]+)/i);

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

async function fetchTvAsahiHoroscope(): Promise<HoroscopeData[]> {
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

interface OhaasaFeedItem {
	onair_date: string;
	detail: OhaasaDetailEntry[];
}

/** The latest broadcast. The feed changes around 05:00 JST on weekdays and keeps the last broadcast on days off. */
async function fetchOfficialFeed(): Promise<DailyHoroscope> {
	const res = await fetch('https://www.asahi.co.jp/data/ohaasa2020/horoscope.json', {
		headers: { 'User-Agent': 'Mozilla/5.0' },
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new Error(`ohaasa feed fetch failed: ${res.status}`);
	const rawData = (await res.json()) as OhaasaFeedItem | OhaasaFeedItem[];
	const item = Array.isArray(rawData) ? rawData[0] : rawData;
	const date = /^(\d{4})(\d{2})(\d{2})$/.exec(item?.onair_date ?? '');
	if (!date || !Array.isArray(item.detail) || item.detail.length === 0) throw new Error('Failed to parse ohaasa feed');

	const horoscopes = item.detail
		.map((d) => {
			const rank = Number.parseInt(d.ranking_no, 10);
			if (!Number.isFinite(rank)) return null;
			return {
				rank,
				zodiacCode: d.horoscope_st,
				zodiac: ZODIAC_MAP[d.horoscope_st] ?? { jp: '', ko: '', en: '' },
				...parseHoroscopeText(d.horoscope_text)
			};
		})
		.filter((entry): entry is HoroscopeData => entry !== null)
		.sort((a, b) => a.rank - b.rank);
	if (horoscopes.length === 0) throw new Error('Failed to parse ohaasa feed');
	return { date: `${date[1]}/${date[2]}/${date[3]}`, source: 'ohaasa', translated: false, horoscopes };
}

/** Today's horoscope, or the last official broadcast when nothing newer can be read. */
export async function fetchOhaasaRaw(): Promise<DailyHoroscope> {
	const today = getTodayDateString();
	const official = await fetchOfficialFeed().catch((error: unknown) => {
		logger.warn('ohaasa feed failed, trying tv-asahi', { error: String(error) });
		return null;
	});
	if (official && official.date >= today) return official;

	try {
		return { date: today, source: 'tv-asahi', translated: false, horoscopes: await fetchTvAsahiHoroscope() };
	} catch (error) {
		// TV Asahi answers 406 to some networks.
		if (!official) throw error;
		logger.info(`tv-asahi unavailable, serving the ${official.date} broadcast: ${String(error)}`);
		return official;
	}
}

export function ohaasaCacheKey(date: string): string {
	return `ohaasa:ko:${date.replace(/\//g, '')}`;
}
