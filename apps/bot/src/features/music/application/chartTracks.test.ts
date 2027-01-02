import type { Track } from 'lavalink-client';
import { describe, expect, it, vi } from 'vitest';
import { ChartTrackResolver } from './chartTracks.ts';

const song = { rank: 1, title: '노래', artist: '가수' };
const found = { encoded: 'found', info: { title: '가수 노래', author: '가수', duration: 200_000, isStream: false } } as unknown as Track;
const makeNode = () => ({
	search: vi.fn(async () => ({ tracks: [found] })),
	decode: { singleTrack: vi.fn(async (encoded: string, requester: unknown) => ({ ...found, encoded, requester }) as Track | null) }
});

describe('ChartTrackResolver', () => {
	it('미리 찾아 둔 곡은 검색하지 않고 신청자를 붙여 풀어요', async () => {
		const node = makeNode();
		const { resolve } = new ChartTrackResolver().toSavedTrack({ ...song, encoded: 'ready' });
		await expect(resolve(node, { id: '1' })).resolves.toMatchObject({ encoded: 'ready', requester: { id: '1' } });
		expect(node.search).not.toHaveBeenCalled();
	});

	it('미리 찾은 곡을 풀지 못하면 검색해요', async () => {
		const node = makeNode();
		node.decode.singleTrack.mockRejectedValue(new Error('bad encoding'));
		await expect(new ChartTrackResolver().toSavedTrack({ ...song, encoded: 'old' }).resolve(node, {})).resolves.toBe(found);
	});

	it('아직 못 찾은 곡은 한 번만 검색하고 하루 동안 기억해요', async () => {
		let now = 0;
		const node = makeNode();
		const { resolve } = new ChartTrackResolver(() => now).toSavedTrack(song);
		await resolve(node, {});
		await resolve(node, {});
		expect(node.search).toHaveBeenCalledOnce();
		now = 25 * 60 * 60_000;
		await resolve(node, {});
		expect(node.search).toHaveBeenCalledTimes(2);
	});
});
