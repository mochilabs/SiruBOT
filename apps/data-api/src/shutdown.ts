import { getLogger } from './utils/logger.ts';

const logger = getLogger('shutdown');

const IDLE_SWEEP_MS = 100;
const HUBS_TIMEOUT_MS = 1_500;
const CACHE_TIMEOUT_MS = 500;
const DB_TIMEOUT_MS = 1_000;
// Time kept back from the HTTP drain for the steps after it, Sentry flush included.
const AFTER_DRAIN_RESERVE_MS = 4_000;

export interface CloseSteps {
	fastify: { close: () => PromiseLike<unknown>; server: { closeAllConnections: () => void; closeIdleConnections: () => void } };
	schedulers: (() => void)[];
	hubs: { stop: () => Promise<void> }[];
	disconnectCache: () => Promise<void>;
	disconnectDb: () => Promise<void>;
}

async function bounded(step: string, ms: number, run: () => PromiseLike<unknown>): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timedOut = new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), ms)));
	try {
		const finished = await Promise.race([Promise.resolve(run()).then(() => true), timedOut]);
		if (!finished) logger.warn(`${step} did not finish within ${ms}ms; continuing shutdown`);
		return finished;
	} catch (error) {
		logger.error(`${step} failed during shutdown:`, String(error));
		return true;
	} finally {
		clearTimeout(timer);
	}
}

// New requests are refused and SSE ends inside fastify.close() (preClose); Redis and the DB stay up until requests drain.
export function createClose(steps: CloseSteps, totalMs: number): () => Promise<void> {
	const drainMs = Math.max(Math.floor(totalMs / 2), totalMs - AFTER_DRAIN_RESERVE_MS);
	const run = async () => {
		// server.close() only drops sockets that are idle right then; a keep-alive socket that finishes later would hold it open.
		const sweep = setInterval(() => steps.fastify.server.closeIdleConnections(), IDLE_SWEEP_MS);
		const drained = await bounded('HTTP drain', drainMs, () => steps.fastify.close());
		clearInterval(sweep);
		if (!drained) steps.fastify.server.closeAllConnections();
		for (const stop of steps.schedulers) {
			try {
				stop();
			} catch (error) {
				logger.error('scheduler stop failed during shutdown:', String(error));
			}
		}
		await bounded('Redis hubs stop', HUBS_TIMEOUT_MS, () => Promise.allSettled(steps.hubs.map((hub) => hub.stop())));
		await bounded('Redis disconnect', CACHE_TIMEOUT_MS, steps.disconnectCache);
		await bounded('DB disconnect', DB_TIMEOUT_MS, steps.disconnectDb);
	};
	let closing: Promise<void> | null = null;
	return () => (closing ??= run());
}
