import type { StoredQueue, Track } from 'lavalink-client';
import { describe, expect, it, vi } from 'vitest';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { isPendingTrack } from '../lavalink/queue/pendingTrack.ts';
import { CachedQueueStore } from '../lavalink/queue/queueStore.ts';
import { ensureTrackUid } from '../lavalink/queue/queueWrapper.ts';
import { ChartTracks } from './chartTracks.ts';

const song = (title: string) => ({ title, artist: '가수' });

function setup() {
	type Row = { key: string; encoded: string | null; searchedAt: Date };
	const rows = new Map<string, Row>();
	const clock = { now: 0 };
	const waits: number[] = [];
	const chartTrack = {
		findUnique: vi.fn(async ({ where }: { where: { key: string } }) => rows.get(where.key) ?? null),
		findMany: vi.fn(async ({ where }: { where: { key: { in: string[] } } }) =>
			[...rows.values()].filter((row) => where.key.in.includes(row.key))
		),
		upsert: vi.fn(async ({ create }: { create: Row }) => void rows.set(create.key, create))
	};
	const node = {
		search: vi.fn(async ({ query }: { query: string }) => ({
			tracks: [{ encoded: `enc:${query}`, info: { title: query, author: '가수', duration: 200_000, isStream: false } } as unknown as Track]
		})),
		decode: {
			singleTrack: vi.fn(
				async (encoded: string, requester: unknown) => ({ encoded, requester, info: { title: encoded.slice('enc:'.length) } }) as Track | null
			)
		}
	};
	const create = () =>
		new ChartTracks({ db: { chartTrack } as never, logger: { warn: vi.fn() }, now: () => clock.now, wait: async (ms) => waits.push(ms) });
	return { chartTrack, clock, node, waits, create };
}

describe('ChartTracks', () => {
	it('처음 틀 때만 검색하고, 재시작한 뒤에도 저장한 곡을 신청자만 바꿔 써요', async () => {
		const { node, create } = setup();
		await create().find(song('노래'), node, { id: '1' });
		await expect(create().find(song('노래'), node, { id: '2' })).resolves.toMatchObject({
			encoded: 'enc:가수 노래',
			requester: { id: '2' }
		});
		expect(node.search).toHaveBeenCalledOnce();
	});

	it('같은 곡을 동시에 틀어도 한 번만 검색해요', async () => {
		const { node, create } = setup();
		const tracks = create();
		const resolve = (target: typeof node, requester: unknown) => tracks.find(song('노래'), target, requester);
		const [first, second] = await Promise.all([resolve(node, { id: '1' }), resolve(node, { id: '2' })]);
		expect(node.search).toHaveBeenCalledOnce();
		expect([first?.requester, second?.requester]).toEqual([{ id: '1' }, { id: '2' }]);
	});

	it('다섯 곡은 바로, 그다음부터는 2초에 한 번씩 검색해요', async () => {
		const { node, waits, create } = setup();
		const resolver = create();
		await Promise.all(Array.from({ length: 8 }, (_, index) => resolver.find(song(`곡${index}`), node, {})));
		expect(waits).toEqual([2_000, 4_000, 6_000]);
	});

	it('못 찾은 곡은 하루, 찾은 곡은 30일 뒤에 다시 찾아요', async () => {
		const { clock, node, create } = setup();
		node.search.mockResolvedValueOnce({ tracks: [] });
		const tracks = create();
		const missing = { resolve: (target: typeof node, requester: unknown) => tracks.find(song('없는 곡'), target, requester) };
		await expect(missing.resolve(node, {})).resolves.toBeUndefined();
		await expect(missing.resolve(node, {})).resolves.toBeUndefined();
		expect(node.search).toHaveBeenCalledTimes(1);
		clock.now = 25 * 60 * 60_000;
		await expect(missing.resolve(node, {})).resolves.toBeDefined();
		clock.now += 29 * 24 * 60 * 60_000;
		await missing.resolve(node, {});
		expect(node.search).toHaveBeenCalledTimes(2);
		clock.now += 2 * 24 * 60 * 60_000;
		await missing.resolve(node, {});
		expect(node.search).toHaveBeenCalledTimes(3);
	});

	it('저장한 곡을 풀지 못하거나 DB가 끊겨도 검색해서 틀어요', async () => {
		const { chartTrack, node, create } = setup();
		const tracks = create();
		const resolve = (target: typeof node, requester: unknown) => tracks.find(song('노래'), target, requester);
		await resolve(node, {});
		node.decode.singleTrack.mockRejectedValueOnce(new Error('bad encoding'));
		await expect(resolve(node, {})).resolves.toMatchObject({ encoded: 'enc:가수 노래' });
		chartTrack.findUnique.mockRejectedValueOnce(new Error('db down'));
		chartTrack.upsert.mockRejectedValueOnce(new Error('db down'));
		await expect(resolve(node, {})).resolves.toMatchObject({ encoded: 'enc:가수 노래' });
	});

	it('유튜브가 오류로 답한 곡은 없는 곡으로 저장하지 않고, 세 번 이어지면 10분 동안 검색을 쉬어요', async () => {
		const { chartTrack, clock, node, create } = setup();
		const resolver = create();
		const play = (title: string) => resolver.find(song(title), node, {});
		node.search.mockResolvedValue({ loadType: 'error', tracks: [] } as never);
		for (const title of ['하나', '둘', '셋', '넷', '다섯']) await expect(play(title)).rejects.toThrow();
		expect(node.search).toHaveBeenCalledTimes(3);
		expect(chartTrack.upsert).not.toHaveBeenCalled();

		clock.now = 11 * 60_000;
		node.search.mockResolvedValue({ tracks: [] });
		await expect(play('하나')).resolves.toBeUndefined();
		expect(node.search).toHaveBeenCalledTimes(4);
	});
});

describe('차례가 되기 직전에 영상 찾기', () => {
	function queueOf(titles: string[]) {
		const { node, create } = setup();
		const charts = create();
		const tracks = titles.map((title) => charts.createPending(song(title), { id: '1' }));
		const player = { guildId: 'g', node, repeatMode: 'off', queue: { current: null, tracks } } as unknown as CustomPlayer;
		return { charts, node, player, titles: () => player.queue.tracks.map((track) => [track.info.title, Boolean(track.encoded)]) };
	}

	it('다음 한 곡만 검색해서 같은 자리에서 채우고 신청자와 고유 번호를 지켜요', async () => {
		const { charts, node, player, titles } = queueOf(['하나', '둘', '셋']);
		const first = player.queue.tracks[0]!;
		const uid = ensureTrackUid(first);
		await charts.prepareNext(player);
		await charts.prepareNext(player);
		expect(node.search).toHaveBeenCalledOnce();
		expect(titles()).toEqual([
			['가수 하나', true],
			['둘', false],
			['셋', false]
		]);
		expect(player.queue.tracks[0]).toBe(first);
		expect(first).toMatchObject({ requester: { id: '1' }, userData: { uid } });
		expect('resolve' in first || isPendingTrack(first)).toBe(false);
	});

	it('누가 이미 튼 곡은 검색 없이 다 채우고, 없는 곡은 빼고, 나머지만 제목으로 넣어요', async () => {
		const { node, create } = setup();
		const charts = create();
		await charts.warm(song('튼 곡'), node);
		node.search.mockResolvedValueOnce({ tracks: [] });
		await charts.warm(song('없는 곡'), node);
		const multipleTracks = vi.fn(async (encoded: string[], requester: unknown) =>
			encoded.map((value) => ({ encoded: value, requester }) as Track)
		);
		const entries = ['튼 곡', '없는 곡', '새 곡'].map(song);
		const tracks = await charts.createTracks(entries, { id: '1' }, { decode: { multipleTracks } });
		expect(tracks.map(isPendingTrack)).toEqual([false, true]);
		expect(tracks[0]).toMatchObject({ encoded: 'enc:가수 튼 곡', requester: { id: '1' } });
		await expect(charts.missingFrom(entries)).resolves.toEqual([song('새 곡')]);
		expect(node.search).toHaveBeenCalledTimes(2);
	});

	it('영상을 찾기 전에도 차트의 앨범 그림이 있어요', () => {
		const { create } = setup();
		const artworkUrl = 'https://image.genie.co.kr/a.jpg';
		expect(create().createPending({ ...song('하나'), artworkUrl }, { id: '1' }).info.artworkUrl).toBe(artworkUrl);
	});

	it('맞는 영상이 없는 곡은 빼고 그다음 곡을 찾아요', async () => {
		const { charts, node, player, titles } = queueOf(['하나', '둘']);
		node.search.mockResolvedValueOnce({ tracks: [] });
		await charts.prepareNext(player);
		expect(titles()).toEqual([['가수 둘', true]]);
	});

	it('검색이 막히면 미리 준비할 때는 그대로 두고, 당장 틀어야 하면 빼요', async () => {
		const { charts, node, player, titles } = queueOf(['하나', '둘']);
		node.search.mockRejectedValueOnce(new Error('blocked'));
		await charts.prepareNext(player);
		expect(titles()).toEqual([
			['하나', false],
			['둘', false]
		]);
		node.search.mockRejectedValueOnce(new Error('blocked'));
		await charts.prepareNext(player, { now: true });
		expect(titles()).toEqual([['가수 둘', true]]);
	});

	it('저장했다 불러온 곡도 다시 찾을 수 있어요', async () => {
		const { charts, player, titles } = queueOf(['하나']);
		const store = new CachedQueueStore({} as never, {
			logger: { getSubLogger: () => ({ trace: vi.fn(), warn: vi.fn() }) } as never,
			getAudio: () => undefined,
			attachPending: (track) => void charts.attach(track)
		});
		const restored = store.parse(JSON.stringify({ current: null, previous: [], tracks: player.queue.tracks })) as StoredQueue;
		expect(typeof (restored.tracks[0] as { resolve?: unknown }).resolve).toBe('function');
		player.queue.tracks.splice(0, 1, ...restored.tracks);
		await charts.prepareNext(player);
		expect(titles()).toEqual([['가수 하나', true]]);
	});
});
