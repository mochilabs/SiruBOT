import { msUntilKst } from '@sirubot/utils/kst';
import { parseClock } from './parseClock.ts';

export interface DailyKstScheduleOptions {
	at: string;
	fallback: { hour: number; minute: number };
	jitterMaxMs?: number;
	minDelayMs?: number;
	onScheduled?: (nextRunAt: number) => void;
	run: () => Promise<unknown>;
	runImmediately?: boolean;
}

export function scheduleDailyKst(options: DailyKstScheduleOptions): () => void {
	let stopped = false;
	let timer: NodeJS.Timeout | null = null;
	const jitterMaxMs = options.jitterMaxMs ?? 30 * 60_000;
	const minDelayMs = options.minDelayMs ?? 60_000;

	const scheduleNext = () => {
		if (stopped) return;
		const { hour, minute } = parseClock(options.at, options.fallback);
		const delayMs = Math.max(minDelayMs, msUntilKst(new Date(), hour, minute, jitterMaxMs));
		options.onScheduled?.(Date.now() + delayMs);
		timer = setTimeout(() => {
			if (stopped) return;
			void options.run().finally(scheduleNext);
		}, delayMs);
		timer.unref?.();
	};

	if (options.runImmediately) {
		void options.run().finally(scheduleNext);
	} else {
		scheduleNext();
	}

	return () => {
		stopped = true;
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
	};
}
