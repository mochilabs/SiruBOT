function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
	if (!signal) return new Promise((resolve) => setTimeout(resolve, ms));
	if (signal.aborted) return Promise.reject(signal.reason);
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			clearTimeout(timer);
			reject(signal.reason);
		};
		const timer = setTimeout(() => {
			signal.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		signal.addEventListener('abort', onAbort, { once: true });
	});
}

export class SerialRateLimiter {
	private tail: Promise<void> = Promise.resolve();
	private last = Number.NEGATIVE_INFINITY;

	public constructor(
		private readonly minIntervalMs: number,
		private readonly now: () => number = Date.now,
		private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void> = defaultSleep
	) {}

	public schedule<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
		if (signal?.aborted) return Promise.reject(signal.reason);
		const run = this.tail.then(async () => {
			signal?.throwIfAborted();
			const wait = this.last + this.minIntervalMs - this.now();
			if (wait > 0) await this.sleep(wait, signal);
			signal?.throwIfAborted();
			this.last = this.now();
			return task();
		});
		this.tail = run.then(
			() => undefined,
			() => undefined
		);
		return run;
	}
}
