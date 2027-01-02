import { BoundedMap } from '@sirubot/utils/boundedMap';

const MAX_KEYS = 5_000;

class MemoryCache {
	private readonly entries = new BoundedMap<string, { value: unknown; expiresAt: number }>(MAX_KEYS);

	public get<T>(key: string): T | undefined {
		const entry = this.entries.get(key);
		if (!entry) return undefined;
		if (entry.expiresAt > Date.now()) return entry.value as T;
		this.entries.delete(key);
		return undefined;
	}

	public set(key: string, value: unknown, ttlSeconds: number): void {
		this.entries.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
	}

	public clear(): void {
		this.entries.clear();
	}
}

export const memoryCache = new MemoryCache();
