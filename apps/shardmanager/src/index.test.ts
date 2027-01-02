import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const envConfig = { SHARD_COUNT: 2, SHARDS_PER_PROCESS: 2, DISCORD_TOKEN: 'test-token' };

describe('shardmanager bootstrap gracefulShutdown', () => {
	let onceHandlers: Map<string, (...args: unknown[]) => void>;
	let managerStopped: ReturnType<typeof vi.fn<() => Promise<void>>>;
	let managerStarted: ReturnType<typeof vi.fn<(shardCount: number) => void>>;
	let serverStop: ReturnType<typeof vi.fn<() => Promise<void>>>;
	let sentryClose: ReturnType<typeof vi.fn<(timeout?: number) => Promise<boolean>>>;
	let exitSpy: ReturnType<typeof vi.spyOn>;
	let onceSpy: ReturnType<typeof vi.spyOn>;
	let onSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.resetModules();
		onceHandlers = new Map();
		managerStopped = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
		managerStarted = vi.fn<(shardCount: number) => void>();
		serverStop = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
		sentryClose = vi.fn<(timeout?: number) => Promise<boolean>>().mockResolvedValue(true);

		onceSpy = vi.spyOn(process, 'once').mockImplementation(((event: string, listener: (...args: unknown[]) => void) => {
			onceHandlers.set(event, listener);
			return process;
		}) as typeof process.once);
		onSpy = vi.spyOn(process, 'on').mockImplementation((() => process) as typeof process.on);
		exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);

		vi.doMock('./instrument.ts', () => ({}));
		vi.doMock('@sentry/node', () => ({ close: sentryClose }));
		vi.doMock('@sirubot/utils/sentry', () => ({
			registerProcessErrorHandlers: vi.fn(),
			captureSentryException: vi.fn()
		}));
		vi.doMock('./config/env.ts', () => ({ validateEnv: () => envConfig }));
		vi.doMock('./utils/gateway.ts', () => ({ getGatewayInfo: vi.fn() }));
		vi.doMock('./server.ts', () => ({
			ShardManagerServer: class {
				setupRoutes = vi.fn().mockResolvedValue(undefined);
				start = vi.fn().mockResolvedValue(undefined);
				stop = serverStop;
				getNotifier = () => ({ managerStarted, managerStopped });
			}
		}));
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	async function boot() {
		await import('./index.ts');
		await vi.waitFor(() => {
			expect(onceHandlers.has('SIGTERM')).toBe(true);
			expect(onceHandlers.has('SIGINT')).toBe(true);
		});
	}

	it('registers SIGTERM and SIGINT with process.once and shuts down cleanly once even on re-entry', async () => {
		await boot();

		expect(onceSpy).toHaveBeenCalledWith('SIGTERM', expect.any(Function));
		expect(onceSpy).toHaveBeenCalledWith('SIGINT', expect.any(Function));
		expect(onSpy).not.toHaveBeenCalledWith('SIGTERM', expect.any(Function));
		expect(onSpy).not.toHaveBeenCalledWith('SIGINT', expect.any(Function));

		let resolveStopped!: () => void;
		managerStopped.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveStopped = resolve;
				})
		);

		const sigterm = onceHandlers.get('SIGTERM')!;
		const sigint = onceHandlers.get('SIGINT')!;
		sigterm('SIGTERM');
		sigint('SIGINT');
		sigterm('SIGTERM');

		expect(managerStopped).toHaveBeenCalledTimes(1);
		resolveStopped();

		await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(0));
		expect(serverStop).toHaveBeenCalledTimes(1);
		expect(sentryClose).toHaveBeenCalledWith(2000);
		expect(exitSpy).toHaveBeenCalledTimes(1);
	});

	it('still stops shardManager and closes Sentry when managerStopped rejects', async () => {
		await boot();
		managerStopped.mockRejectedValueOnce(new Error('webhook failed'));

		onceHandlers.get('SIGTERM')!('SIGTERM');

		await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(1));
		expect(serverStop).toHaveBeenCalledTimes(1);
		expect(sentryClose).toHaveBeenCalledWith(2000);
	});
});
