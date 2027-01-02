import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PLAYLISTS_PER_USER, MAX_TRACKS_PER_PLAYLIST } from '@sirubot/utils/playlistImport';
import { AudioService } from './audioService.ts';
import { createPlaylistImport, uniquePlaylistName, type LoadedPlaylist } from './playlistImport.ts';
import { createPlaylistPlayback } from './playlistPlayback.ts';

vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.216.34' }] }));

const YOUTUBE = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf&index=2';
const YOUTUBE_CLEAN = 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';
const SPOTIFY_ID = '37i9dQZF1DXcBWIGoYBM5M';
const SPOTIFY = `https://open.spotify.com/intl-ko/playlist/${SPOTIFY_ID}?si=1`;
const OWNED = '11111111-1111-4111-8111-111111111111';

type TrackRow = { id: string; title: string; url: string; source: string; duration: number; isrc: string | null };
type Entry = { playlistId: string; trackId: string; position: number };
type PlaylistRow = { id: string; userId: string; name: string };

/** Keeps the parts of PostgreSQL the import relies on: advisory locks held to the end of a transaction, unique keys and rollback. */
function fakeDb() {
	const store = { playlists: [] as PlaylistRow[], entries: [] as Entry[], tracks: new Map<string, TrackRow>() };
	const locks = new Map<string, Promise<void>>();
	const unique = () => Object.assign(new Error('unique'), { code: 'P2002' });
	const calls = { trackBatches: [] as string[][], entryBatches: [] as number[], beforeCreate: null as null | (() => void) };
	let nextId = 0;

	const client = (releases: (() => void)[], undo: (() => void)[]) => ({
		$executeRaw: async (_sql: TemplateStringsArray, key: string) => {
			const previous = locks.get(key);
			let release!: () => void;
			locks.set(key, new Promise<void>((resolve) => (release = resolve)));
			await previous;
			releases.push(release);
			return 1;
		},
		playlist: {
			findFirst: async ({ where }: { where: { id: string; userId: string } }) =>
				store.playlists.find((row) => row.id === where.id && row.userId === where.userId) ?? null,
			findMany: async ({ where }: { where: { userId: string } }) => store.playlists.filter((row) => row.userId === where.userId),
			create: async ({ data }: { data: Omit<PlaylistRow, 'id'> }) => {
				calls.beforeCreate?.();
				if (store.playlists.some((row) => row.userId === data.userId && row.name === data.name)) throw unique();
				const row = { id: `new-${++nextId}`, ...data };
				store.playlists.push(row);
				undo.push(() => store.playlists.splice(store.playlists.indexOf(row), 1));
				return row;
			}
		},
		playlistTrack: {
			findMany: async ({ where }: { where: { playlistId: string } }) => store.entries.filter((row) => row.playlistId === where.playlistId),
			createMany: async ({ data }: { data: Entry[] }) => {
				calls.entryBatches.push(data.length);
				const taken = new Set(store.entries.map((row) => `${row.playlistId}:${row.position}`));
				if (data.some((row) => taken.has(`${row.playlistId}:${row.position}`))) throw unique();
				store.entries.push(...data);
			}
		},
		track: {
			createMany: async ({ data }: { data: TrackRow[] }) => {
				calls.trackBatches.push(data.map((row) => row.id));
				for (const row of data) if (!store.tracks.has(row.id)) store.tracks.set(row.id, row);
			}
		}
	});
	const db = {
		...client([], []),
		user: { upsert: vi.fn(async () => ({})) },
		$transaction: async (run: (tx: ReturnType<typeof client>) => Promise<unknown>) => {
			const releases: (() => void)[] = [];
			const undo: (() => void)[] = [];
			try {
				return await run(client(releases, undo));
			} catch (error) {
				for (const revert of undo.reverse()) revert();
				throw error;
			} finally {
				for (const release of releases) release();
			}
		}
	};
	const trackIds = (playlistId: string) =>
		store.entries
			.filter((row) => row.playlistId === playlistId)
			.sort((a, b) => a.position - b.position)
			.map((row) => row.trackId);
	return { db: db as never, store, calls, trackIds };
}

const track = (id: string, info: Partial<LoadedPlaylist['tracks'][number]['info']> = {}): LoadedPlaylist['tracks'][number] => ({
	info: {
		identifier: id,
		title: `곡 ${id}`,
		author: '가수',
		duration: 1000,
		uri: `https://www.youtube.com/watch?v=${id}`,
		sourceName: 'youtube',
		...info
	}
});
const loaded = (ids: string[], extra: Partial<LoadedPlaylist> = {}): LoadedPlaylist => ({
	name: '출근길',
	tracks: ids.map((id) => track(id)),
	total: ids.length,
	...extra
});

let fake: ReturnType<typeof fakeDb>;
const loadPlaylist = vi.fn();
const service = () => createPlaylistImport({ db: fake.db, loadPlaylist });

beforeEach(() => {
	fake = fakeDb();
	loadPlaylist.mockReset().mockResolvedValue(loaded(['c', 'a', 'b']));
});

describe('플레이리스트 가져오기 종료 처리', () => {
	it('stop() 뒤의 요청은 받지 않고, 불러오는 중이던 목록은 저장하지 않아요', async () => {
		const importer = service();
		let release!: () => void;
		loadPlaylist.mockImplementation(() => new Promise<LoadedPlaylist>((resolve) => (release = () => resolve(loaded(['a'])))));
		const running = importer.importLink({ userId: '1', link: YOUTUBE });
		await vi.waitFor(() => expect(loadPlaylist).toHaveBeenCalled());
		await importer.stop();
		release();
		await expect(running).rejects.toThrow('다시 시작');
		await expect(importer.importLink({ userId: '2', link: YOUTUBE })).rejects.toThrow('다시 시작');
		expect(fake.store.playlists).toHaveLength(0);
	});

	it('stop()은 저장 중인 가져오기가 끝날 때까지 기다려요', async () => {
		const importer = service();
		let release!: () => void;
		(fake.db as { user: { upsert: ReturnType<typeof vi.fn> } }).user.upsert.mockImplementation(
			() => new Promise((resolve) => (release = () => resolve({})))
		);
		const running = importer.importLink({ userId: '1', link: YOUTUBE });
		await vi.waitFor(() => expect(release).toBeDefined());
		let stopped = false;
		const stopping = importer.stop().then(() => (stopped = true));
		await new Promise((resolve) => setImmediate(resolve));
		expect(stopped).toBe(false);
		release();
		await stopping;
		expect((await running).added).toBe(3);
		expect(fake.store.playlists).toHaveLength(1);
	});
});

describe('플레이리스트 가져오기', () => {
	it('원래 이름의 새 플레이리스트에 원래 순서대로 담고, 다시 만든 주소만 넘겨요', async () => {
		const result = await service().importLink({ userId: '1', link: YOUTUBE });
		expect(loadPlaylist).toHaveBeenCalledWith(expect.objectContaining({ source: 'youtube', url: YOUTUBE_CLEAN }));
		expect(result).toEqual({ playlistId: 'new-1', playlistName: '출근길', created: true, added: 3, duplicates: 0, missing: 0, overLimit: 0 });
		expect(fake.trackIds('new-1')).toEqual(['c', 'a', 'b']);
		expect(fake.store.entries.map((row) => row.position)).toEqual([0, 1, 2]);
		expect(fake.calls.trackBatches).toEqual([['a', 'b', 'c']]);
	});

	it('같은 이름이 있으면 번호를 붙여요', async () => {
		fake.store.playlists.push({ id: 'p1', userId: '1', name: '출근길' }, { id: 'p2', userId: '1', name: '출근길 2' });
		expect((await service().importLink({ userId: '1', link: YOUTUBE })).playlistName).toBe('출근길 3');
	});

	it('이미 있는 플레이리스트에는 뒤에 이어 담고 겹치는 곡은 건너뛰어요', async () => {
		fake.store.playlists.push({ id: OWNED, userId: '1', name: '내 목록' });
		fake.store.entries.push({ playlistId: OWNED, trackId: 'x', position: 0 }, { playlistId: OWNED, trackId: 'a', position: 4 });
		loadPlaylist.mockResolvedValue(loaded(['c', 'a', 'b', 'c']));
		const result = await service().importLink({ userId: '1', link: YOUTUBE, playlistId: OWNED });
		expect(result).toMatchObject({ playlistId: OWNED, playlistName: '내 목록', created: false, added: 2, duplicates: 2 });
		expect(fake.store.entries.slice(2)).toEqual([
			{ playlistId: OWNED, trackId: 'c', position: 5 },
			{ playlistId: OWNED, trackId: 'b', position: 6 }
		]);
	});

	it('남의 플레이리스트에는 담지 않고 불러오지도 않아요', async () => {
		fake.store.playlists.push({ id: OWNED, userId: '2', name: '남의 목록' });
		await expect(service().importLink({ userId: '1', link: YOUTUBE, playlistId: OWNED })).rejects.toMatchObject({ kind: 'not_found' });
		expect(loadPlaylist).not.toHaveBeenCalled();
	});

	it('한도까지만 담고 넘친 곡 수를 알려줘요', async () => {
		fake.store.playlists.push({ id: OWNED, userId: '1', name: '큰 목록' });
		const fill = (count: number) =>
			(fake.store.entries = Array.from({ length: count }, (_, position) => ({ playlistId: OWNED, trackId: `old${position}`, position })));
		fill(MAX_TRACKS_PER_PLAYLIST - 2);
		const input = { userId: '1', link: YOUTUBE, playlistId: OWNED };
		expect(await service().importLink(input)).toMatchObject({ added: 2, overLimit: 1 });
		expect(fake.trackIds(OWNED).slice(-2)).toEqual(['c', 'a']);

		fill(MAX_TRACKS_PER_PLAYLIST);
		await expect(service().importLink(input)).rejects.toMatchObject({ kind: 'conflict', userMessage: expect.stringContaining('10,000곡까지') });
	});

	it('플레이리스트를 더 만들 수 없으면 아무것도 쓰지 않아요', async () => {
		for (let i = 0; i < MAX_PLAYLISTS_PER_USER; i++) fake.store.playlists.push({ id: `p${i}`, userId: '1', name: `목록 ${i}` });
		await expect(service().importLink({ userId: '1', link: YOUTUBE })).rejects.toMatchObject({ kind: 'conflict' });
		expect(fake.store.entries).toEqual([]);
	});

	it('비었거나 없는 목록이면 플레이리스트를 만들지 않고 이유를 알려줘요', async () => {
		for (const answer of [null, loaded([])]) {
			loadPlaylist.mockResolvedValue(answer);
			await expect(service().importLink({ userId: '1', link: SPOTIFY })).rejects.toMatchObject({ code: 'playlist_empty' });
		}
		expect(fake.store.playlists).toEqual([]);
	});

	it('다시 재생할 수 없는 로컬 파일과 덜 불러온 곡은 불러오지 못한 곡으로 세요', async () => {
		loadPlaylist.mockResolvedValue({ name: '섞인 목록', tracks: [track('a'), track('local', { uri: undefined })], total: 5 });
		expect(await service().importLink({ userId: '1', link: YOUTUBE })).toMatchObject({ added: 1, missing: 4 });
		expect([...fake.store.tracks.keys()]).toEqual(['a']);
	});

	it('곡이 많으면 나눠서 쓰고, 정수 범위를 넘는 길이는 0으로 저장해요', async () => {
		const ids = Array.from({ length: 1_201 }, (_, index) => `t${index}`);
		const list = loaded(ids);
		list.tracks[0] = track('t0', { duration: 9_223_372_036_854_775_807 });
		loadPlaylist.mockResolvedValue(list);
		expect((await service().importLink({ userId: '1', link: YOUTUBE })).added).toBe(1_201);
		expect(fake.calls.entryBatches).toEqual([500, 500, 201]);
		expect(fake.trackIds('new-1')).toEqual(ids);
		expect(fake.store.tracks.get('t0')?.duration).toBe(0);
	});

	it('잘못된 주소는 불러오기 전에 이유와 함께 거절해요', async () => {
		await expect(service().importLink({ userId: '1', link: 'https://www.youtube.com/playlist?list=WL' })).rejects.toMatchObject({
			kind: 'invalid_input',
			code: 'link_private'
		});
		expect(loadPlaylist).not.toHaveBeenCalled();
	});
});

describe('동시에 가져오기', () => {
	it('같은 사람이 두 번 누르면 하나만 실행하고, 끝나면 다시 받아요', async () => {
		const imports = service();
		const [first, second] = await Promise.allSettled([
			imports.importLink({ userId: '1', link: YOUTUBE }),
			imports.importLink({ userId: '1', link: YOUTUBE })
		]);
		expect(first.status).toBe('fulfilled');
		expect(second).toMatchObject({ status: 'rejected', reason: { code: 'import_busy' } });
		expect(fake.store.playlists).toHaveLength(1);
		await expect(imports.importLink({ userId: '1', link: YOUTUBE })).resolves.toMatchObject({ playlistName: '출근길 2' });
	});

	it('봇과 대시보드가 같은 목록에 동시에 담아도 순서와 곡이 겹치지 않아요', async () => {
		fake.store.playlists.push({ id: OWNED, userId: '1', name: '내 목록' });
		loadPlaylist.mockResolvedValueOnce(loaded(['a', 'b', 'c'])).mockResolvedValueOnce(loaded(['b', 'c', 'd']));
		const input = { userId: '1', link: YOUTUBE, playlistId: OWNED };
		const results = await Promise.all([service().importLink(input), service().importLink(input)]);
		expect(results.map((result) => [result.added, result.duplicates])).toEqual([
			[3, 0],
			[1, 2]
		]);
		expect(fake.trackIds(OWNED)).toEqual(['a', 'b', 'c', 'd']);
		expect(fake.store.entries.map((row) => row.position)).toEqual([0, 1, 2, 3]);
	});

	it('이름을 고른 사이 같은 이름이 생기면 다른 이름으로 다시 해요', async () => {
		fake.calls.beforeCreate = () => {
			fake.calls.beforeCreate = null;
			fake.store.playlists.push({ id: 'raced', userId: '1', name: '출근길' });
		};
		expect((await service().importLink({ userId: '1', link: YOUTUBE })).playlistName).toBe('출근길 2');
		expect(fake.trackIds('raced')).toEqual([]);
	});
});

describe('uniquePlaylistName', () => {
	it('즐겨찾기와 빈 이름을 피하고 50자 안에서 번호를 붙여요', () => {
		expect(uniquePlaylistName('즐겨찾기', new Set())).toBe('즐겨찾기 2');
		expect(uniquePlaylistName('   ', new Set())).toBe('가져온 플레이리스트');
		const long = '가'.repeat(80);
		const first = uniquePlaylistName(long, new Set());
		expect(first).toBe('가'.repeat(50));
		expect(uniquePlaylistName(long, new Set([first]))).toBe(`${'가'.repeat(48)} 2`);
	});

	it('대시보드 입력 칸처럼 UTF-16 길이로 50자를 세고 이모지를 반으로 자르지 않아요', () => {
		const name = uniquePlaylistName(`a${'🎵'.repeat(40)}`, new Set());
		expect(name).toBe(`a${'🎵'.repeat(24)}`);
		expect(uniquePlaylistName('🎵'.repeat(40), new Set(['🎵'.repeat(25)]))).toBe(`${'🎵'.repeat(24)} 2`);
	});

	it.each(['\u3164', '\u200b\u200b', '\u2800 \u2800'])('눈에 보이는 글자가 없는 이름은 기본 이름으로 바꿔요', (name) => {
		expect(uniquePlaylistName(name, new Set())).toBe('가져온 플레이리스트');
	});
});

describe('음악 서버에서 불러오기', () => {
	const request = vi.fn();
	const node = (sources: string[], connected = true) => ({ connected, info: { sourceManagers: sources }, request });
	const audioService = (...nodes: ReturnType<typeof node>[]) =>
		new AudioService({
			logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
			getAudio: () => ({ nodeManager: { nodes: new Map(nodes.map((item, index) => [index, item])) } })
		} as never);
	const imports = (audio: AudioService) => createPlaylistImport({ db: fake.db, loadPlaylist: (link) => audio.loadPlaylist(link) });
	const spotifyTrack = (id: string) => ({
		info: {
			identifier: id,
			title: `Song ${id}`,
			author: 'Artist',
			length: 200_000,
			isStream: false,
			uri: `https://open.spotify.com/track/${id}`,
			artworkUrl: null,
			isrc: 'USRC17607839',
			sourceName: 'spotify'
		}
	});

	beforeEach(() => {
		request.mockReset();
	});

	it('Spotify를 못 쓰는 서버면 요청하지 않고 그 이유를 알려줘요', async () => {
		await expect(imports(audioService(node(['youtube']))).importLink({ userId: '1', link: SPOTIFY })).rejects.toMatchObject({
			code: 'source_unsupported',
			userMessage: expect.stringContaining('Spotify 목록을 불러올 수 없어요')
		});
		expect(request).not.toHaveBeenCalled();
	});

	it('연결된 서버가 없거나 응답이 늦으면 다시 시도하라고 해요', async () => {
		await expect(imports(audioService(node(['youtube'], false))).importLink({ userId: '1', link: YOUTUBE })).rejects.toMatchObject({
			kind: 'unavailable'
		});
		request.mockRejectedValue(new DOMException('timeout', 'TimeoutError'));
		await expect(imports(audioService(node(['youtube']))).importLink({ userId: '1', link: YOUTUBE })).rejects.toMatchObject({
			kind: 'unavailable',
			userMessage: expect.stringContaining('제때 불러오지 못했어요')
		});
	});

	it('서버가 오류 응답을 주면 빈 목록이 아니라 불러오기 실패로 안내해요', async () => {
		request.mockResolvedValue({ status: 500, error: 'Internal Server Error', path: '/v4/loadtracks' });
		await expect(imports(audioService(node(['youtube']))).importLink({ userId: '1', link: YOUTUBE })).rejects.toMatchObject({
			kind: 'unavailable'
		});
	});

	it.each(['empty', 'error', 'track'])('목록이 아닌 응답(%s)은 빈 목록으로 안내해요', async (loadType) => {
		request.mockResolvedValue({ loadType, data: {} });
		await expect(imports(audioService(node(['spotify']))).importLink({ userId: '1', link: SPOTIFY })).rejects.toMatchObject({
			code: 'playlist_empty'
		});
	});

	it('encoded가 없는 Spotify 곡도 저장하고, 저장한 곡을 플레이리스트 재생으로 틀어요', async () => {
		request.mockResolvedValue({
			loadType: 'playlist',
			data: { info: { name: 'Mix' }, pluginInfo: { totalTracks: 3 }, tracks: [spotifyTrack('s2'), spotifyTrack('s1')] }
		});
		const result = await imports(audioService(node(['youtube']), node(['youtube', 'spotify']))).importLink({ userId: '1', link: SPOTIFY });
		expect(decodeURIComponent(request.mock.calls[0]![0])).toBe(`/loadtracks?identifier=https://open.spotify.com/playlist/${SPOTIFY_ID}`);
		expect(result).toMatchObject({ playlistName: 'Mix', added: 2, missing: 1 });

		const saved = fake.trackIds(result.playlistId).map((id) => ({ track: fake.store.tracks.get(id)! }));
		expect(saved[0]!.track).toMatchObject({ source: 'spotify', isrc: 'USRC17607839', duration: 200_000 });

		const search = vi.fn(async ({ query }: { query: string }) => ({ tracks: [{ encoded: `enc:${query}`, info: { title: query } }] }));
		const enqueueTrack = vi.fn();
		const playback = createPlaylistPlayback({
			audioService: { getOrCreatePlayer: vi.fn(async () => ({})), connectPlayer: vi.fn(), enqueueTrack, ensurePlayback: vi.fn() } as never,
			getAudio: () => ({ getPlayer: () => undefined, nodeManager: { leastUsedNodes: () => [{ search }] } }) as never
		});
		const member = { voice: { channelId: 'voice', deaf: false } };
		await playback.playSavedTracks({ guildId: 'g', channelId: null, member, user: { id: '1', username: 'u' } }, saved);
		expect(search.mock.calls.map(([query]) => query)).toEqual([
			{ query: 'https://open.spotify.com/track/s2', source: 'spsearch' },
			{ query: 'https://open.spotify.com/track/s1', source: 'spsearch' }
		]);
		expect(enqueueTrack.mock.calls[0]![1].map((item: { encoded: string }) => item.encoded)).toEqual([
			'enc:https://open.spotify.com/track/s2',
			'enc:https://open.spotify.com/track/s1'
		]);
	});
});
