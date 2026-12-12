export type MemoryCacheEntry<T> = {
	data: T;
	expiresAt: number;
};

export type MemoryCacheOptions = {
	ttl: number;
	maxSize: number;
};

export class MemoryCache<Key, Value> {
	private cache: Map<Key, MemoryCacheEntry<Value>> = new Map();
	private memoryCacheOptions: MemoryCacheOptions;

	public constructor(memoryCacheOptions: MemoryCacheOptions) {
		this.memoryCacheOptions = memoryCacheOptions;
	}

	public set(key: Key, value: Value) {
		if (!this.cache.has(key) && this.cache.size >= this.memoryCacheOptions.maxSize) {
			const oldestKey = this.cache.keys().next().value;
			if (oldestKey !== undefined) {
				this.cache.delete(oldestKey);
			}
		}

		this.cache.set(key, {
			data: value,
			expiresAt: Date.now() + this.memoryCacheOptions.ttl
		});
	}

	public get(key: Key): Value | undefined {
		const entry = this.cache.get(key);
		if (!entry) return undefined;

		if (entry.expiresAt < Date.now()) {
			this.cache.delete(key);
			return undefined;
		}

		this.cache.delete(key);
		this.cache.set(key, entry);
		return entry.data;
	}

	public delete(key: Key) {
		this.cache.delete(key);
	}

	public deleteWhere(predicate: (key: Key) => boolean): number {
		let removed = 0;
		for (const key of [...this.cache.keys()]) {
			if (predicate(key)) {
				this.cache.delete(key);
				removed++;
			}
		}
		return removed;
	}

	public size(): number {
		return this.cache.size;
	}

	public has(key: Key): boolean {
		const entry = this.cache.get(key);
		if (!entry) return false;

		if (entry.expiresAt < Date.now()) {
			this.cache.delete(key);
			return false;
		}

		return true;
	}

	public getStats() {
		const now = Date.now();
		let expiredCount = 0;

		for (const [, entry] of this.cache.entries()) {
			if (entry.expiresAt < now) {
				expiredCount++;
			}
		}

		return {
			totalSize: this.cache.size,
			expiredCount,
			maxSize: this.memoryCacheOptions.maxSize,
			ttl: this.memoryCacheOptions.ttl
		};
	}
}
