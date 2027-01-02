import type { Track } from 'lavalink-client';
import { describe, expect, it, vi } from 'vitest';
import { ChartTrackResolver } from './chartTracks.ts';

const song = (title: string) => ({ rank: 1, title, artist: '가수' });

function setup() {
	type Row = { key: string; encoded: string | null; searchedAt: Date };
	const rows = new Map<string, Row>();
	const clock = { now: 0 };
	const waits: number[] = [];
	const chartTrack = {
		findUnique: vi.fn(async ({ where }: { where: { key: string } }) => rows.get(where.key) ?? null),
		upsert: vi.fn(async ({ create }: { create: Row }) => void rows.set(create.key, create))
	};
	const node = {
		search: vi.fn(async ({ query }: { query: string }) => ({
			tracks: [{ encoded: `enc:${query}`, info: { title: query, author: '가수', duration: 200_000, isStream: false } } as unknown as Track]
		})),
		decode: { singleTrack: vi.fn(async (encoded: string, requester: unknown) => ({ encoded, requester }) as Track | null) }
	};
	const create = () =>
		new ChartTrackResolver({ db: { chartTrack } as never, logger: { warn: vi.fn() }, now: () => clock.now, wait: async (ms) => waits.push(ms) });
	return { chartTrack, clock, node, waits, create };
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

	it('못 찾은 곡은 하루, 찾은 곡은 30일 뒤에 다시 찾아요', async () => {
		const { clock, node, create } = setup();
		node.search.mockResolvedValueOnce({ tracks: [] });
		const missing = create().toSavedTrack(song('없는 곡'));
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
		const { resolve } = create().toSavedTrack(song('노래'));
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
		const play = (title: string) => resolver.toSavedTrack(song(title)).resolve(node, {});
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
