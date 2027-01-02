import { MemoryCache } from '@sirubot/utils';

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_COOLDOWN_MS = 10_000;

export interface FlightQuota {
	allow(guildId: string, userId: string): 'ok' | 'cooldown' | 'daily_limit';
}

export function createFlightQuota(options: { dailyLimit: number; now?: () => number }): FlightQuota {
	const now = options.now ?? Date.now;
	const cooldowns = new MemoryCache<string, true>({ ttl: USER_COOLDOWN_MS, maxSize: 5_000 });
	let windowStart = now();
	let used = 0;
	return {
		allow(guildId, userId) {
			const key = `${guildId}:${userId}`;
			if (cooldowns.has(key)) return 'cooldown';
			const t = now();
			if (t - windowStart >= DAY_MS) {
				windowStart = t;
				used = 0;
			}
			if (used >= options.dailyLimit) return 'daily_limit';
			used += 1;
			cooldowns.set(key, true);
			return 'ok';
		}
	};
}
