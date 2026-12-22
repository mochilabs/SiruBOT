import { SHARD_SHUTDOWN_CAP_MS } from '@sirubot/shardclient/ws-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stopOnFence } from './shardIdentity.ts';

describe('stopOnFence', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('runs the graceful shutdown and forces the exit if it hangs', async () => {
		let fence: (reason: string) => void = () => {};
		const stop = vi.fn(() => new Promise<void>(() => {}));
		const forceExit = vi.fn();
		stopOnFence({ onFenced: (callback) => void (fence = callback) }, stop, forceExit);
		expect(stop).not.toHaveBeenCalled();

		fence('lost');
		expect(stop).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(SHARD_SHUTDOWN_CAP_MS - 1);
		expect(forceExit).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(forceExit).toHaveBeenCalledTimes(1);
	});
});
