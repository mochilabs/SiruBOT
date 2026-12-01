import { parseLrc, type LyricLine } from '@sirubot/utils/lrc';
import { normalizeArtist, normalizeTitle } from '@sirubot/utils/trackIdentity';
import type { LyricsResult } from './types.ts';

const SEARCH_API = 'https://music.163.com/api/cloudsearch/pc';
const LYRIC_API = 'https://music.163.com/api/song/lyric';
const TIMEOUT_MS = 10_000;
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

async function neteaseJson<T>(url: string): Promise<T | null> {
	const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!res.ok) throw new Error(`netease failed: ${res.status}`);
	return (await res.json()) as T;
}

function artistMatches(name: string, wanted: string): boolean {
	const a = normalizeArtist(name);
	const b = normalizeArtist(wanted);
	if (!a || !b) return false;
	return a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)));
}

function songArtists(song: NeteaseSong): string {
	return (song.ar ?? []).map((a) => a.name).join(' ');
}

/** 같은 곡 후보를 재생시간 일치 순으로 정렬해요. 일치하지 않는 후보는 원래 순서를 유지한 채 뒤로 밀려요. */
function rankSameTrackSongs(songs: NeteaseSong[], cleaned: { track: string; artist: string }, durationMs: number): NeteaseSong[] {
	const sameTrack = songs.filter((s) => normalizeTitle(s.name) === normalizeTitle(cleaned.track) && artistMatches(songArtists(s), cleaned.artist));
	const scored = sameTrack.map((song) => ({
		song,
		delta: durationMs > 0 && song.dt ? Math.abs(durationMs - song.dt) : Infinity
	}));
	return scored.sort((a, b) => a.delta - b.delta).map((s) => s.song);
}

const CREDIT_PATTERN =
	/词|曲|编曲|作词|作曲|制作|演唱|混音|母带|和声|录音|作詞|作曲|編曲|Lyrics|Composer|Composed|Written|Produced|Arranged|Producer|Mixed|Mastered/;

/** 제목·아티스트를 함께 담은 "곡명 - 가수" 머리줄이지, 실제 가사가 제목 단어를 담은 줄과 구분되게 해요. */
function isTitleHeader(text: string, trackName: string, artists: readonly string[]): boolean {
	const t = normalizeTitle(text);
	const title = normalizeTitle(trackName);
	if (!title || !t) return false;
	const art = artists.map((a) => normalizeArtist(a)).filter((a) => a.length >= 2);
	return t.includes(title) && art.some((a) => t.includes(a));
}

/**
 * Netease LRC는 앞쪽에 곡 제목·크레딧 줄을 실어 보내므로, 첫 실제 가사가 나오기 전까지 그 줄들을 버려요.
 * 원본 타임스탬프(밀리초)를 그대로 남겨 싱크 정밀도를 유지해요.
 */
function cleanLrc(raw: string, trackName: string, artists: readonly string[]): { synced: string; lines: LyricLine[] } | null {
	const kept: string[] = [];
	let started = false;
	for (const rawLine of raw.split(/\r?\n/)) {
		const tag = /^\s*(\[[^\]]*\])\s*(.*)$/.exec(rawLine);
		if (!tag) continue;
		const text = tag[2]!.trim();
		if (!text) continue;
		if (!started && (CREDIT_PATTERN.test(text) || isTitleHeader(text, trackName, artists))) continue;
		started = true;
		kept.push(rawLine);
	}
	if (kept.length < 2) return null;
	const lines = parseLrc(kept.join('\n'));
	if (lines.filter((l) => l.text.trim()).length < 2) return null;
	return { synced: kept.join('\n'), lines };
}

async function lyricForSong(song: NeteaseSong, cleanedArtist: string): Promise<LyricsResult | null> {
	const lyric = await neteaseJson<{ lrc?: { lyric?: string } }>(`${LYRIC_API}?id=${song.id}&lv=1&kv=1&tv=-1`);
	const raw = lyric?.lrc?.lyric?.trim();
	if (!raw) return null;
	const artists = (song.ar ?? []).map((a) => a.name);
	const result = cleanLrc(raw, song.name, artists.length > 0 ? artists : [cleanedArtist]);
	if (!result) return null;
	return {
		trackName: song.name,
		artistName: songArtists(song) || cleanedArtist,
		plainLyrics: result.lines.map((l) => l.text).join('\n'),
		syncedLyrics: result.synced,
		durationSec: song.dt ? Math.round(song.dt / 1000) : null,
		hasWordSync: false,
		wordSync: null,
		matchKind: 'netease'
	};
}

export async function fetchNeteaseLyricsForTrack(cleaned: { track: string; artist: string }, durationMs: number): Promise<LyricsResult | null> {
	const q = `${cleaned.artist} ${cleaned.track}`.trim();
	if (!q) return null;
	const search = await neteaseJson<{ result?: { songs?: NeteaseSong[] } }>(`${SEARCH_API}?type=1&s=${encodeURIComponent(q)}&limit=20&offset=0`);
	const ranked = rankSameTrackSongs(search?.result?.songs ?? [], cleaned, durationMs);
	// 같은 곡 후보 중 첫 곡이 싱크 없는 평문만 갖고 있으면 다음 후보에서 싱크 가사를 찾아요.
	for (const song of ranked) {
		const result = await lyricForSong(song, cleaned.artist).catch(() => null);
		if (result) return result;
	}
	return null;
}

export async function fetchNeteaseLyrics(query: string): Promise<LyricsResult | null> {
	const q = query.trim();
	if (!q) return null;
	const search = await neteaseJson<{ result?: { songs?: NeteaseSong[] } }>(`${SEARCH_API}?type=1&s=${encodeURIComponent(q)}&limit=5&offset=0`);
	const song = search?.result?.songs?.[0];
	if (!song) return null;
	const lyric = await neteaseJson<{ lrc?: { lyric?: string } }>(`${LYRIC_API}?id=${song.id}&lv=1&kv=1&tv=-1`);
	const raw = lyric?.lrc?.lyric?.trim();
	if (!raw) return null;
	const artists = (song.ar ?? []).map((a) => a.name);
	const result = cleanLrc(raw, song.name, artists);
	if (!result) return null;
	return {
		trackName: song.name,
		artistName: songArtists(song),
		plainLyrics: result.lines.map((l) => l.text).join('\n'),
		syncedLyrics: result.synced,
		durationSec: song.dt ? Math.round(song.dt / 1000) : null,
		hasWordSync: false,
		wordSync: null,
		matchKind: 'netease'
	};
}
