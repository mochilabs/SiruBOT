export interface GuildSingleFlight {
	has(guildId: string): boolean;
	tryAcquire(guildId: string): (() => void) | null;
	run<T>(guildId: string, onConflict: () => T, fn: () => Promise<T>): Promise<T>;
}

export function singleFlightPerGuild(): GuildSingleFlight {
	const inFlight = new Set<string>();
	return {
		has: (guildId) => inFlight.has(guildId),
		tryAcquire(guildId) {
			if (inFlight.has(guildId)) return null;
			inFlight.add(guildId);
			return () => inFlight.delete(guildId);
		},
		async run(guildId, onConflict, fn) {
			if (inFlight.has(guildId)) return onConflict();
			inFlight.add(guildId);
			try {
				return await fn();
			} finally {
				inFlight.delete(guildId);
			}
		}
	};
}
