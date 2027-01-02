import { parseLrc } from '@sirubot/utils/lrc';
import { normalizeArtist, normalizeTitle } from '@sirubot/utils/trackIdentity';
import type { CrawlerLyrics, LyricsTiming } from '@sirubot/utils/crawlerContract';
import type { WantedTrack } from '@sirubot/utils/lyricsQuery';
import { matchTrack } from './lyricsMatch.ts';
import { CREDIT_PATTERN, fetchLyricsJson, timingOf, withTiming } from './lyricsShared.ts';

const SEARCH_API = 'https://music.163.com/api/cloudsearch/pc';
const LYRIC_API = 'https://music.163.com/api/song/lyric';
/** 같은 곡 후보 중 가사를 받아 볼 최대 개수 */
const MAX_LYRIC_LOOKUPS = 3;
const HEADERS = {
	'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
	Referer: 'https://music.163.com/'
};

interface NeteaseSong {
	id: number;
	name: string;
	ar?: { name: string }[];
	dt?: number;
}

function songArtists(song: NeteaseSong): string {
	return (song.ar ?? []).map((a) => a.name).join(', ');
}

/** 같은 곡만 골라 길이가 비슷한 순으로 정렬해요. */
function rankSameTrackSongs(songs: NeteaseSong[], wanted: WantedTrack): { song: NeteaseSong; timing: LyricsTiming }[] {
	const delta = (song: NeteaseSong) => (wanted.durationMs > 0 && song.dt ? Math.abs(wanted.durationMs - song.dt) : Infinity);
	return songs
		.flatMap((song) => {
			const timing = matchTrack(wanted, { title: song.name, artist: songArtists(song), durationMs: song.dt ?? 0 });
			return timing ? [{ song, timing }] : [];
		})
		.sort((a, b) => delta(a.song) - delta(b.song) || 0);
}

/** 제목·아티스트를 함께 담은 "곡명 - 가수" 머리줄이지, 실제 가사가 제목 단어를 담은 줄과 구분되게 해요. */
function isTitleHeader(text: string, trackName: string, artists: readonly string[]): boolean {
	const t = normalizeTitle(text);
	const title = normalizeTitle(trackName);
	if (!title || !t) return false;
	const art = artists.map((a) => normalizeArtist(a)).filter((a) => a.length >= 2);
	return t.includes(title) && art.some((a) => t.includes(a));
}

function isSkippableHeader(text: string, trackName: string, artists: readonly string[]): boolean {
	return CREDIT_PATTERN.test(text) || isTitleHeader(text, trackName, artists);
}

/**
 * Netease LRC는 앞쪽에 곡 제목·크레딧 줄을 실어 보내므로, 첫 실제 가사가 나오기 전까지 그 줄들을 버려요.
 * 원본 타임스탬프(밀리초)를 그대로 남겨 싱크 정밀도를 유지하고, 타임스탬프가 없으면 평문 가사를 남겨요.
 */
function cleanLrc(raw: string, trackName: string, artists: readonly string[]): { synced: string | null; plain: string } | null {
	const keptSynced: string[] = [];
	const keptPlain: string[] = [];
	let startedSynced = false;
	let startedPlain = false;
	for (const rawLine of raw.split(/\r?\n/)) {
		const tag = /^\s*(\[[^\]]*\])\s*(.*)$/.exec(rawLine);
		if (tag) {
			const text = tag[2]!.trim();
			if (!text) continue;
			if (!startedSynced && isSkippableHeader(text, trackName, artists)) continue;
			startedSynced = true;
			keptSynced.push(rawLine);
			if (startedPlain || !isSkippableHeader(text, trackName, artists)) {
				startedPlain = true;
				keptPlain.push(text);
			}
			continue;
		}
		const text = rawLine.trim();
		if (!text) continue;
		if (!startedPlain && isSkippableHeader(text, trackName, artists)) continue;
		startedPlain = true;
		keptPlain.push(text);
	}
	if (keptSynced.length >= 2) {
		const lines = parseLrc(keptSynced.join('\n'));
		if (lines.filter((l) => l.text.trim()).length >= 2) {
			return { synced: keptSynced.join('\n'), plain: lines.map((l) => l.text).join('\n') };
		}
	}
	if (keptPlain.length >= 2) {
		return { synced: null, plain: keptPlain.join('\n') };
	}
	return null;
}

async function lyricForSong(song: NeteaseSong, cleanedArtist = '', signal?: AbortSignal): Promise<CrawlerLyrics | null> {
	const lyric = await fetchLyricsJson<{ lrc?: { lyric?: string } }>(`${LYRIC_API}?id=${song.id}&lv=1&kv=1&tv=-1`, HEADERS, signal);
	const raw = lyric?.lrc?.lyric?.trim();
	if (!raw) return null;
	const artists = (song.ar ?? []).map((a) => a.name);
	const fallbackArtists = artists.length > 0 ? artists : cleanedArtist ? [cleanedArtist] : [];
	const result = cleanLrc(raw, song.name, fallbackArtists);
	if (!result) return null;
	return {
		trackName: song.name,
		artistName: songArtists(song) || cleanedArtist,
		plainLyrics: result.plain,
		syncedLyrics: result.synced,
		durationSec: song.dt ? Math.round(song.dt / 1000) : null,
		hasWordSync: false,
		wordSync: null,
		matchKind: 'netease',
		provider: 'netease'
	};
}

export async function fetchNeteaseLyricsForTrack(wanted: WantedTrack, signal?: AbortSignal): Promise<CrawlerLyrics | null> {
	const q = `${wanted.artist} ${wanted.track}`.trim();
	if (!q) return null;
	const songs = await searchSongs(q, 20, signal);
	let fallback: CrawlerLyrics | null = null;
	// 첫 후보에 싱크 가사가 없거나 곡보다 길면 다음 후보에서 찾아요.
	for (const { song, timing } of rankSameTrackSongs(songs, wanted).slice(0, MAX_LYRIC_LOOKUPS)) {
		const lyric = await lyricForSong(song, wanted.artist, signal);
		const checked = lyric && timingOf(timing, lyric.syncedLyrics, wanted.durationMs);
		const result = lyric && checked && withTiming(lyric, checked);
		if (result && result.syncedLyrics && checked === timing) return result;
		if (result && (!fallback || (!fallback.syncedLyrics && result.syncedLyrics))) fallback = result;
	}
	return fallback;
}

async function searchSongs(query: string, limit: number, signal?: AbortSignal): Promise<NeteaseSong[]> {
	const search = await fetchLyricsJson<{ result?: { songs?: NeteaseSong[] } }>(
		`${SEARCH_API}?type=1&s=${encodeURIComponent(query)}&limit=${limit}&offset=0`,
		HEADERS,
		signal
	);
	return search?.result?.songs ?? [];
}

/** 사용자가 직접 검색했을 때만 써요. 같은 곡인지 확인하지 않아요. */
export async function fetchNeteaseLyrics(query: string): Promise<CrawlerLyrics | null> {
	const q = query.trim();
	if (!q) return null;
	const song = (await searchSongs(q, 5))[0];
	return song ? lyricForSong(song) : null;
}
