import type { LavalinkManager } from 'lavalink-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomPlayer } from './customPlayer.ts';

function makePlayer() {
	const node = { connected: true, options: {}, updatePlayer: vi.fn().mockResolvedValue({}) };
	const manager = {
		options: { queueOptions: {}, playerOptions: {}, advancedOptions: {} },
		emit: vi.fn(),
		nodeManager: { nodes: new Map(), leastUsedNodes: () => [node] },
		utils: {}
	} as unknown as LavalinkManager;
	const player = new CustomPlayer({ guildId: 'guild', voiceChannelId: 'voice', node: node as never }, manager, true);
	player.playing = true;
	return player;
}

describe('재생 위치', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('일시정지하면 그 자리에 멈추고, 다시 재생하면 바로 흘러요', async () => {
		const player = makePlayer();
		player.lastPosition = 10_000;
		player.lastPositionChange = Date.now();
		vi.advanceTimersByTime(4_000);

		await player.pause();
		expect(player.position).toBe(14_000);
		vi.advanceTimersByTime(60_000);
		expect(player.position).toBe(14_000);

		await player.resume();
		vi.advanceTimersByTime(1_500);
		expect(player.position).toBe(15_500);
	});

	it('멈춘 동안 Lavalink 갱신이 와도 흐르지 않아요', async () => {
		const player = makePlayer();
		await player.pause();
		player.lastPosition = 14_000;
		player.lastPositionChange = Date.now();
		vi.advanceTimersByTime(4_900);
		expect(player.position).toBe(14_000);
	});
});
