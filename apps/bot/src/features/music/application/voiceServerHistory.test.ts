import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleOf, VoiceServerHistory, type VoiceServerNode } from './voiceServerHistory.ts';

const node = (over: Partial<VoiceServerNode> = {}): VoiceServerNode => ({
	id: 'NODE-1',
	connected: true,
	heartBeatPing: 23.4,
	stats: { playingPlayers: 3 },
	...over
});

describe('VoiceServerHistory', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('1분마다 적고, 두 시간이 넘은 것은 버리고, 지금 상태를 맨 끝에 붙여요', async () => {
		const target = node();
		const history = new VoiceServerHistory(() => [target]);
		history.start();
		await vi.advanceTimersByTimeAsync(3 * 60_000);
		expect(history.recent(target)).toHaveLength(4);
		await vi.advanceTimersByTimeAsync(300 * 60_000);
		const samples = history.recent(node({ heartBeatPing: 50 }));
		expect(samples).toHaveLength(121);
		expect(samples.at(-1)!.at - samples[0]!.at).toBeLessThanOrEqual(120 * 60_000);
		expect(samples.at(-1)).toMatchObject({ pingMs: 50, playing: 3 });
		await history.stop();
	});

	it('끊겼거나 아직 재지 못한 값은 0이 아니라 비워 둬요', () => {
		expect(sampleOf(node({ connected: false }))).toMatchObject({ pingMs: null, playing: null });
		expect(sampleOf(node({ heartBeatPing: 0, stats: null }))).toMatchObject({ pingMs: null, playing: null });
	});

	it('없어진 음성 서버의 기록은 지우고, 멈추면 더 적지 않아요', async () => {
		const target = node();
		let nodes = [target];
		const history = new VoiceServerHistory(() => nodes);
		history.start();
		await vi.advanceTimersByTimeAsync(60_000);
		nodes = [];
		await vi.advanceTimersByTimeAsync(60_000);
		expect(history.recent(target)).toHaveLength(1);
		await history.stop();
		expect(vi.getTimerCount()).toBe(0);
	});
});
