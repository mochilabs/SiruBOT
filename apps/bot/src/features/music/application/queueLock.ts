import { enqueueOperation } from '@sirubot/utils';

export type QueueLock = <T>(guildId: string, operation: () => Promise<T>) => Promise<T>;

export function createQueueLock(): QueueLock {
	const chains = new Map<string, Promise<void>>();
	return (guildId, operation) => enqueueOperation(chains, guildId, operation);
}
