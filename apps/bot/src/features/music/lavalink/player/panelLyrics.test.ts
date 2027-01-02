import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayDomainError, type LyricsResult } from '../../../../services/dataApiClient.ts';
import type { CustomPlayer } from './customPlayer.ts';
import { PanelLyrics } from './panelLyrics.ts';

const SYNCED = '[00:10.00]one\n[00:20.00]two\n[00:30.00]three';
const lyrics = (over: Partial<LyricsResult> = {}): LyricsResult => ({
	trackName: '곡',
	artistName: '가수',
	plainLyrics: null,
	syncedLyrics: SYNCED,
	timing: 'exact',
	...over
});

function track(id: string, over: Record<string, unknown> = {}, requester: unknown = { id: 'user' }) {
	return { info: { identifier: id, uri: `https://x/${id}`, title: id, author: '가수', duration: 60_000, isStream: false, ...over }, requester };
}

function player(guildId = 'guild', current: unknown = track('a')) {
	return { guildId, position: 0, paused: false, filterState: { toggles: [] }, queue: { current } } as unknown as CustomPlayer & {
		position: number;
	};
}

const play = (target: CustomPlayer, next: unknown) => void ((target.queue as { current: unknown }).current = next);
const flush = () => vi.advanceTimersByTimeAsync(0);

describe('PanelLyrics', () => {
	const search = vi.fn();
	const onReady = vi.fn();
	let panel: PanelLyrics;

	beforeEach(() => {
		vi.useFakeTimers();
		search.mockReset().mockResolvedValue([lyrics()]);
		onReady.mockReset();
		panel = new PanelLyrics({ logger: { debug: vi.fn(), warn: vi.fn() }, search, onReady });
	});
	afterEach(() => vi.useRealTimers());

	async function ready(target = player()) {
		panel.sync(target);
		await flush();
		return target;
	}

	it('저장된 번역만 달라고 하고, 같은 곡은 다시 묻지 않아요', async () => {
		const current = await ready();
		panel.sync(current);
		await flush();
		expect(search).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'a', durationMs: 60_000 }), { cachedTranslation: true });
		expect(onReady).toHaveBeenCalledExactlyOnceWith(current);
		expect(panel.frame(current)).toMatchObject({ cue: -1, next: ['one'] });
	});

	it.each([
		['길이가 어긋난 싱크 가사', { timing: 'near' as const }],
		['길이를 모르는 가사', { timing: 'unknown' as const }],
		['정확한지 알려 주지 않은 가사', { timing: undefined }],
		['싱크가 없는 가사', { syncedLyrics: null }]
	])('%s는 보여주지 않아요', async (_name, over) => {
		search.mockResolvedValue([lyrics(over)]);
		const current = await ready();
		expect(panel.frame(current)).toBeNull();
		expect(panel.nextCueInMs(current, null)).toBeNull();
		expect(onReady).not.toHaveBeenCalled();
	});

	it('찾는 중인지, 찾아도 없는지 알려줘요', async () => {
		const onMissing = vi.fn();
		panel = new PanelLyrics({ logger: { debug: vi.fn(), warn: vi.fn() }, search, onReady, onMissing });
		const current = player();
		search.mockRejectedValueOnce(new GatewayDomainError('lyrics_not_found', '없어요'));
		panel.sync(current);
		expect(panel.slot(current)).toBe('searching');
		await flush();
		expect(panel.slot(current)).toBe('missing');
		expect(onMissing).toHaveBeenCalledExactlyOnceWith(current);

		play(current, track('b'));
		await ready(current);
		expect(panel.slot(current)).toMatchObject({ next: ['one'] });
		(current.filterState.toggles as string[]).push('nightcore');
		expect(panel.slot(current)).toBe('missing');
	});

	it('늦게 온 옛 곡 가사는 버려요', async () => {
		let answer!: (value: LyricsResult[]) => void;
		search.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const current = await ready();
		play(current, track('b'));
		search.mockResolvedValueOnce([lyrics({ syncedLyrics: '[00:01.00]새 곡\n[00:09.00]둘째' })]);
		await ready(current);
		answer([lyrics()]);
		await flush();
		expect(onReady).toHaveBeenCalledTimes(1);
		expect(panel.frame(current)?.next).toEqual(['새 곡']);
	});

	it('곡이 바뀌면 새 가사가 오기 전에도 옛 가사를 보여주지 않아요', async () => {
		const current = await ready();
		play(current, track('b'));
		expect(panel.frame(current)).toBeNull();
	});

	it('가사가 없으면 다시 묻지 않고, 오류는 30초 뒤 한 번만 다시 물어요', async () => {
		search.mockRejectedValue(new GatewayDomainError('lyrics_not_found', '없음'));
		await ready();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(search).toHaveBeenCalledTimes(1);

		search.mockReset().mockRejectedValue(new Error('down'));
		await ready(player('other'));
		await vi.advanceTimersByTimeAsync(29_000);
		expect(search).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(search).toHaveBeenCalledTimes(2);
	});

	it('한 번에 4곳까지만 물어요', async () => {
		const answers: Array<() => void> = [];
		search.mockImplementation(() => new Promise((resolve) => answers.push(() => resolve([lyrics()]))));
		for (let i = 0; i < 6; i++) panel.sync(player(`g${i}`));
		expect(search).toHaveBeenCalledTimes(4);
		answers[0]!();
		await flush();
		expect(search).toHaveBeenCalledTimes(5);
	});

	it('라이브와 낭독은 찾지 않고, 낭독이 끝나면 받아 둔 가사를 이어서 써요', async () => {
		await ready(player('live', track('live', { isStream: true })));
		expect(search).not.toHaveBeenCalled();
		const current = await ready();
		const song = current.queue.current;
		play(current, track('tts', {}, { id: 'chat_tts_clip' }));
		panel.sync(current);
		expect(panel.frame(current)).toBeNull();
		play(current, song);
		expect(panel.frame(current)).not.toBeNull();
		expect(search).toHaveBeenCalledTimes(1);
	});

	it('속도를 바꾸는 필터에서는 숨겨요', async () => {
		const current = await ready();
		current.filterState = { ...current.filterState, toggles: ['nightcore'] };
		expect(panel.frame(current)).toBeNull();
		current.filterState = { ...current.filterState, toggles: ['karaoke'] };
		expect(panel.frame(current)).not.toBeNull();
	});

	it('줄이 시작하기 0.3초 전에 넘기고, 멈추면 기다리지 않아요', async () => {
		const current = Object.assign(await ready(), { position: 4_000 });
		expect(panel.nextCueInMs(current, -1)).toBe(5_700);
		current.position = 9_700;
		expect(panel.nextCueInMs(current, -1)).toBe(0);
		expect(panel.frame(current)?.current).toEqual(['one']);
		expect(panel.nextCueInMs(current, 0)).toBe(10_000);
		current.paused = true;
		expect(panel.nextCueInMs(current, -1)).toBeNull();
		expect(panel.frame(current)?.current).toEqual(['one']);
	});

	it('위치가 조금 뒤로 가도 줄을 되돌리지 않고, 시간 이동이면 되돌려요', async () => {
		const current = Object.assign(await ready(), { position: 20_000 });
		expect(panel.frame(current)?.current).toEqual(['two']);
		current.position = 19_200;
		expect(panel.frame(current)?.current).toEqual(['two']);
		current.position = 12_000;
		expect(panel.frame(current)?.current).toEqual(['one']);
	});

	it('수정이 3초 넘게 걸리면 30초 쉬고, 그동안 화면에는 남아 있어요', async () => {
		const current = await ready();
		panel.onEdited(current, 3_500);
		expect(panel.nextCueInMs(current, null)).toBeNull();
		expect(panel.frame(current)).not.toBeNull();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(panel.nextCueInMs(current, null)).not.toBeNull();
	});

	it('권한이 없으면 바로, 다른 실패는 연달아 3번이면 그 곡의 가사를 꺼요', async () => {
		const denied = await ready(player('denied'));
		panel.onEditFailed(denied, true);
		expect(panel.frame(denied)).toBeNull();

		const flaky = await ready(player('flaky'));
		panel.onEditFailed(flaky, false);
		panel.onEditFailed(flaky, false);
		panel.onEdited(flaky, 100);
		panel.onEditFailed(flaky, false);
		panel.onEditFailed(flaky, false);
		expect(panel.frame(flaky)).not.toBeNull();
		panel.onEditFailed(flaky, false);
		expect(panel.frame(flaky)).toBeNull();
	});

	it('stop() 뒤에는 도착한 가사도, 새 부탁도, 다시 묻기도 없어요', async () => {
		let answer!: (value: LyricsResult[]) => void;
		search.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const current = await ready();
		search.mockRejectedValueOnce(new Error('down'));
		await ready(player('retrying'));
		await panel.stop();
		expect(vi.getTimerCount()).toBe(0);
		answer([lyrics()]);
		await ready(player('new'));
		expect(search).toHaveBeenCalledTimes(2);
		expect(onReady).not.toHaveBeenCalled();
		expect(panel.frame(current)).toBeNull();
	});
});
