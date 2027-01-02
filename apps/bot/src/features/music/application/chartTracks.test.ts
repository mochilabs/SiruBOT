import type { Track } from 'lavalink-client';
import { describe, expect, it, vi } from 'vitest';
import { ChartTrackResolver } from './chartTracks.ts';

const song = (title: string) => ({ rank: 1, title, artist: '가수' });

function setup() {
	const saved = new Map<string, string>();
	const waits: number[] = [];
	const store = {
		get: vi.fn(async (key: string) => saved.get(key) ?? null),
		set: vi.fn(async (key: string, value: string, _ttl: number) => void saved.set(key, value))
	};
	const node = {
		search: vi.fn(async ({ query }: { query: string }) => ({
			tracks: [{ encoded: `enc:${query}`, info: { title: query, author: '가수', duration: 200_000, isStream: false } } as unknown as Track]
		})),
		decode: { singleTrack: vi.fn(async (encoded: string, requester: unknown) => ({ encoded, requester }) as Track | null) }
	};
	const create = () => new ChartTrackResolver({ store, logger: { warn: vi.fn() }, now: () => 0, wait: async (ms) => waits.push(ms) });
	return { store, node, waits, create };
}

describe('ChartTrackResolver', () => {
	it('처음 틀 때만 검색하고, 재시작한 뒤에도 저장한 곡을 신청자만 바꿔 써요', async () => {
		const { node, create } = setup();
		await create().toSavedTrack(song('노래')).resolve(node, { id: '1' });
		await expect(create().toSavedTrack(song('노래')).resolve(node, { id: '2' })).resolves.toMatchObject({
			encoded: 'enc:가수 노래',
			requester: { id: '2' }
		});
		expect(node.search).toHaveBeenCalledOnce();
	});

	it('같은 곡을 동시에 틀어도 한 번만 검색해요', async () => {
		const { node, create } = setup();
		const { resolve } = create().toSavedTrack(song('노래'));
		const [first, second] = await Promise.all([resolve(node, { id: '1' }), resolve(node, { id: '2' })]);
		expect(node.search).toHaveBeenCalledOnce();
		expect([first?.requester, second?.requester]).toEqual([{ id: '1' }, { id: '2' }]);
	});

	it('다섯 곡은 바로, 그다음부터는 2초에 한 번씩 검색해요', async () => {
		const { node, waits, create } = setup();
		const resolver = create();
		await Promise.all(Array.from({ length: 8 }, (_, index) => resolver.toSavedTrack(song(`곡${index}`)).resolve(node, {})));
		expect(waits).toEqual([2_000, 4_000, 6_000]);
	});

	it('맞는 곡이 없으면 하루 동안 다시 검색하지 않아요', async () => {
		const { store, node, create } = setup();
		node.search.mockResolvedValue({ tracks: [] });
		const { resolve } = create().toSavedTrack(song('없는 곡'));
		await expect(resolve(node, {})).resolves.toBeUndefined();
		await expect(resolve(node, {})).resolves.toBeUndefined();
		expect(node.search).toHaveBeenCalledOnce();
		expect(store.set.mock.calls[0]![2]).toBe(24 * 60 * 60);
	});

	it('저장한 곡을 풀지 못하거나 저장소가 끊겨도 검색해서 틀어요', async () => {
		const { store, node, create } = setup();
		store.get.mockResolvedValueOnce('old');
		node.decode.singleTrack.mockRejectedValueOnce(new Error('bad encoding'));
		await expect(create().toSavedTrack(song('노래')).resolve(node, {})).resolves.toMatchObject({ encoded: 'enc:가수 노래' });
		store.get.mockRejectedValueOnce(new Error('redis down'));
		store.set.mockRejectedValueOnce(new Error('redis down'));
		await expect(create().toSavedTrack(song('노래')).resolve(node, {})).resolves.toMatchObject({ encoded: 'enc:가수 노래' });
	});
});
