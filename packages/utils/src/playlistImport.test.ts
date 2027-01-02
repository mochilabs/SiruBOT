import { describe, expect, it } from 'vitest';
import { parsePlaylistLink, PLAYLIST_IMPORT_LINK_MAX_LENGTH, playlistImportNotes } from './playlistImport.ts';

const LIST = 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';
const YOUTUBE_URL = `https://www.youtube.com/playlist?list=${LIST}`;
const SPOTIFY = '37i9dQZF1DXcBWIGoYBM5M';

describe('parsePlaylistLink', () => {
	it.each([
		`https://www.youtube.com/playlist?list=${LIST}`,
		`https://youtube.com/playlist?list=${LIST}&si=abc`,
		`https://m.youtube.com/playlist?list=${LIST}`,
		`https://music.youtube.com/playlist?list=${LIST}&feature=share`,
		`https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${LIST}&index=3`,
		`https://youtu.be/dQw4w9WgXcQ?list=${LIST}`,
		`  https://WWW.YouTube.com/playlist?list=${LIST}#top  `
	])('YouTube 목록 주소를 깨끗한 주소로 다시 만들어요: %s', (input) => {
		expect(parsePlaylistLink(input)).toEqual({ ok: true, link: { source: 'youtube', kind: 'playlist', id: LIST, url: YOUTUBE_URL } });
	});

	it.each([
		[`https://open.spotify.com/playlist/${SPOTIFY}`, 'playlist'],
		[`https://open.spotify.com/intl-ko/playlist/${SPOTIFY}?si=1234&pt=x`, 'playlist'],
		[`spotify:playlist:${SPOTIFY}`, 'playlist'],
		[`https://open.spotify.com/intl-pt-br/album/${SPOTIFY}/`, 'album'],
		[`spotify:album:${SPOTIFY}`, 'album']
	])('Spotify 목록과 앨범 주소를 깨끗한 주소로 다시 만들어요: %s', (input, kind) => {
		expect(parsePlaylistLink(input)).toEqual({
			ok: true,
			link: { source: 'spotify', kind, id: SPOTIFY, url: `https://open.spotify.com/${kind}/${SPOTIFY}` }
		});
	});

	it.each([
		['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ&start_radio=1', 'mix'],
		['https://music.youtube.com/playlist?list=RDAMVMdQw4w9WgXcQ', 'mix'],
		['https://www.youtube.com/playlist?list=WL', 'private'],
		['https://www.youtube.com/playlist?list=LL', 'private'],
		['https://music.youtube.com/playlist?list=LM', 'private'],
		['https://open.spotify.com/collection/tracks', 'private'],
		['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'not_playlist'],
		['https://youtu.be/dQw4w9WgXcQ', 'not_playlist'],
		[`https://open.spotify.com/track/${SPOTIFY}`, 'not_playlist'],
		[`spotify:track:${SPOTIFY}`, 'not_playlist']
	])('가져올 수 없는 목록은 이유를 알려줘요: %s', (input, reason) => {
		expect(parsePlaylistLink(input)).toEqual({ ok: false, reason });
	});

	it.each([
		'',
		'아이유 노래 모음',
		`http://www.youtube.com/playlist?list=${LIST}`,
		`https://www.youtube.com:8443/playlist?list=${LIST}`,
		`https://user:pw@www.youtube.com/playlist?list=${LIST}`,
		`https://evil.example/playlist?list=${LIST}`,
		`https://www.youtube.com.evil.example/playlist?list=${LIST}`,
		`https://evil.example/https://www.youtube.com/playlist?list=${LIST}`,
		`https://notyoutube.com/playlist?list=${LIST}`,
		'https://www.youtube.com/playlist',
		'https://www.youtube.com/playlist?list=PL%0Aspsearch:abcdef',
		'https://www.youtube.com/playlist?list=PL../../admin',
		`https://www.youtube.com/redirect?list=${LIST}`,
		`https://open.spotify.com/playlist/${SPOTIFY}x`,
		`https://open.spotify.com/playlist/${SPOTIFY}/extra`,
		`https://open.spotify.com/artist/${SPOTIFY}`,
		`spotify:playlist:${SPOTIFY}:extra`,
		`ytsearch:${LIST}`,
		`${YOUTUBE_URL}&x=${'a'.repeat(PLAYLIST_IMPORT_LINK_MAX_LENGTH)}`
	])('허용하지 않는 주소는 거절해요: %s', (input) => {
		expect(parsePlaylistLink(input)).toEqual({ ok: false, reason: 'invalid' });
	});
});

describe('playlistImportNotes', () => {
	it('빠진 곡이 있을 때만 이유를 한 줄씩 써요', () => {
		expect(playlistImportNotes({ duplicates: 0, missing: 0, overLimit: 0 })).toEqual([]);
		expect(playlistImportNotes({ duplicates: 3, missing: 2, overLimit: 1200 })).toEqual([
			'이미 있어서 건너뛴 곡: 3곡',
			'불러오지 못한 곡: 2곡',
			'플레이리스트 한도(10,000곡)를 넘어 담지 못한 곡: 1,200곡'
		]);
	});
});
