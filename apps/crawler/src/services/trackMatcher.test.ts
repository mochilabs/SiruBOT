import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createMatchFile } from './matchFile.ts';
import { TrackMatcher } from './trackMatcher.ts';
import type { YoutubeCandidate } from './youtubeSearch.ts';

const logger = { info: vi.fn(), warn: vi.fn() };
const song = (title: string) => ({ title, artist: '가수' });
const result = (query: string): YoutubeCandidate[] => [
	{ encoded: `enc:${query}`, info: { title: query, author: '가수', duration: 200_000, isStream: false } }
];

describe('TrackMatcher', () => {
	it('새 곡만 찾고, 이미 찾은 곡은 다시 찾지 않아요', async () => {
		const search = vi.fn(async (query: string) => result(query));
		const matcher = new TrackMatcher({ search, logger, gapMs: 0 });
		await matcher.update([song('하나'), song('둘')]);
		await matcher.update([song('둘'), song('셋')]);
		expect(search.mock.calls.flat()).toEqual(['가수 하나', '가수 둘', '가수 셋']);
		expect(matcher.encodedOf(song('둘'))).toBe('enc:가수 둘');
	});

	it('재시작해도 저장한 곡은 다시 찾지 않고, 기간이 지나고 차트에도 없는 곡은 잊어요', async () => {
		const directory = await mkdtemp(path.join(tmpdir(), 'matches-'));
		const search = vi.fn(async (query: string) => result(query));
		const start = (at: number) => new TrackMatcher({ search, logger, gapMs: 0, store: createMatchFile(directory), now: () => at });
		await start(1).update([song('하나'), song('둘')]);
		const restarted = start(2);
		await restarted.update([song('하나')]);
		expect(search).toHaveBeenCalledTimes(2);
		expect(restarted.encodedOf(song('하나'))).toBe('enc:가수 하나');

		await start(30 * 24 * 60 * 60_000).update([song('하나')]);
		expect(Object.keys(await createMatchFile(directory).load())).toHaveLength(1);
		await rm(directory, { recursive: true });
	});

	it('저장 파일이 깨졌으면 처음부터 다시 찾아요', async () => {
		const search = vi.fn(async (query: string) => result(query));
		const store = { load: async () => Promise.reject(new Error('broken')), save: vi.fn(async () => undefined) };
		await new TrackMatcher({ search, logger, gapMs: 0, store }).update([song('하나')]);
		expect(store.save).toHaveBeenCalledOnce();
	});

	it('맞는 곡이 없으면 하루 뒤에 다시 찾아요', async () => {
		let now = 1;
		const search = vi.fn(async () => [] as YoutubeCandidate[]);
		const matcher = new TrackMatcher({ search, logger, gapMs: 0, now: () => now });
		await matcher.update([song('하나')]);
		await matcher.update([song('하나')]);
		expect(search).toHaveBeenCalledOnce();
		now += 25 * 60 * 60_000;
		await matcher.update([song('하나')]);
		expect(search).toHaveBeenCalledTimes(2);
	});

	it('검색이 세 번 이어서 실패하면 멈추고 다음 갱신 때 다시 찾아요', async () => {
		const search = vi
			.fn(async (query: string) => result(query))
			.mockRejectedValueOnce(new Error('1'))
			.mockRejectedValueOnce(new Error('2'))
			.mockRejectedValueOnce(new Error('3'));
		const matcher = new TrackMatcher({ search, logger, gapMs: 0 });
		await matcher.update([song('하나')]);
		expect(search).toHaveBeenCalledTimes(3);
		await matcher.update([song('하나')]);
		expect(matcher.encodedOf(song('하나'))).toBe('enc:가수 하나');
	});

	it('멈추면 기다리는 중이어도 바로 끝나요', async () => {
		const search = vi.fn(async (query: string) => result(query));
		const matcher = new TrackMatcher({ search, logger, gapMs: 60_000 });
		void matcher.update([song('하나'), song('둘')]);
		await vi.waitFor(() => expect(search).toHaveBeenCalledOnce());
		await matcher.stop();
		expect(search).toHaveBeenCalledOnce();
	});
});
