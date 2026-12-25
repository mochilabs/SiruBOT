export const MAX_PLAYLISTS_PER_USER = 100;
export const MAX_TRACKS_PER_PLAYLIST = 10_000;
export const PLAYLIST_IMPORT_LINK_MAX_LENGTH = 500;

export type PlaylistLinkSource = 'youtube' | 'spotify';
export type PlaylistLinkFailure = 'invalid' | 'not_playlist' | 'mix' | 'private';

export interface PlaylistLink {
	source: PlaylistLinkSource;
	kind: 'playlist' | 'album';
	id: string;
	/** Rebuilt from the parsed id, so nothing else the user typed reaches Lavalink. */
	url: string;
}

export type PlaylistLinkResult = { ok: true; link: PlaylistLink } | { ok: false; reason: PlaylistLinkFailure };

export const PLAYLIST_LINK_MESSAGES: Record<PlaylistLinkFailure, string> = {
	invalid: 'YouTube나 Spotify 플레이리스트 주소가 아니에요. 공유 버튼으로 복사한 https 주소를 붙여 넣어 주세요.',
	not_playlist: '곡 하나의 주소예요. 플레이리스트를 열고 그 주소를 붙여 넣어 주세요.',
	mix: 'YouTube 믹스는 볼 때마다 곡이 바뀌어서 가져올 수 없어요. 직접 만든 플레이리스트 주소를 넣어 주세요.',
	private: '나만 볼 수 있는 목록은 가져올 수 없어요. 곡을 공개 플레이리스트에 담은 뒤 그 주소를 넣어 주세요.'
};

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);
const YOUTUBE_SHORT_HOST = 'youtu.be';
const SPOTIFY_HOST = 'open.spotify.com';

const YOUTUBE_LIST_ID = /^[A-Za-z0-9_-]{10,64}$/;
/** Watch later, liked videos and liked music belong to one account. */
const YOUTUBE_PRIVATE_LISTS = new Set(['WL', 'LL', 'LM']);
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_URI = /^spotify:([a-z]+):([A-Za-z0-9]+)$/;
const SPOTIFY_LOCALE = /^intl-[a-z]{2}(?:-[a-z]{2})?$/i;

const fail = (reason: PlaylistLinkFailure): PlaylistLinkResult => ({ ok: false, reason });

function youtubeResult(url: URL, isVideo: boolean): PlaylistLinkResult {
	const id = url.searchParams.get('list');
	if (!id) return fail(isVideo ? 'not_playlist' : 'invalid');
	if (YOUTUBE_PRIVATE_LISTS.has(id)) return fail('private');
	if (id.startsWith('RD')) return fail('mix');
	if (!YOUTUBE_LIST_ID.test(id)) return fail('invalid');
	return { ok: true, link: { source: 'youtube', kind: 'playlist', id, url: `https://www.youtube.com/playlist?list=${id}` } };
}

function spotifyResult(kind: string | undefined, id: string | undefined): PlaylistLinkResult {
	if (kind === 'collection') return fail('private');
	if (kind === 'track') return fail('not_playlist');
	if ((kind !== 'playlist' && kind !== 'album') || !id || !SPOTIFY_ID.test(id)) return fail('invalid');
	return { ok: true, link: { source: 'spotify', kind, id, url: `https://${SPOTIFY_HOST}/${kind}/${id}` } };
}

export function parsePlaylistLink(input: string): PlaylistLinkResult {
	const text = input.trim();
	if (!text || text.length > PLAYLIST_IMPORT_LINK_MAX_LENGTH) return fail('invalid');

	const uri = SPOTIFY_URI.exec(text);
	if (uri) return spotifyResult(uri[1], uri[2]);

	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return fail('invalid');
	}
	if (url.protocol !== 'https:' || url.port || url.username || url.password) return fail('invalid');

	const path = url.pathname.split('/').filter(Boolean);
	if (YOUTUBE_HOSTS.has(url.hostname)) {
		if (path.length !== 1 || (path[0] !== 'playlist' && path[0] !== 'watch')) return fail('invalid');
		return youtubeResult(url, path[0] === 'watch');
	}
	if (url.hostname === YOUTUBE_SHORT_HOST) return path.length === 1 ? youtubeResult(url, true) : fail('invalid');
	if (url.hostname === SPOTIFY_HOST) {
		const [kind, id, ...rest] = SPOTIFY_LOCALE.test(path[0] ?? '') ? path.slice(1) : path;
		if (kind !== 'collection' && rest.length) return fail('invalid');
		return spotifyResult(kind, id);
	}
	return fail('invalid');
}

export interface PlaylistImportResult {
	playlistId: string;
	playlistName: string;
	created: boolean;
	added: number;
	duplicates: number;
	/** Listed by the source but not loaded: removed, private, a local file, or past the node's page limit. */
	missing: number;
	overLimit: number;
}

/** One line per reason a track was left out; empty when everything went in. */
export function playlistImportNotes(result: Pick<PlaylistImportResult, 'duplicates' | 'missing' | 'overLimit'>): string[] {
	const count = (value: number) => `${value.toLocaleString('ko-KR')}곡`;
	return [
		result.duplicates ? `이미 있어서 건너뛴 곡: ${count(result.duplicates)}` : '',
		result.missing ? `불러오지 못한 곡: ${count(result.missing)}` : '',
		result.overLimit ? `플레이리스트 한도(${count(MAX_TRACKS_PER_PLAYLIST)})를 넘어 담지 못한 곡: ${count(result.overLimit)}` : ''
	].filter(Boolean);
}
