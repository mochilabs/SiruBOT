// Insertion-order eviction: writes move a key to the newest end, and a full map evicts its oldest key (reads don't refresh order).
export class BoundedMap<K, V> extends Map<K, V> {
	private readonly maxEntries: number;

	public constructor(maxEntries: number) {
		super();
		this.maxEntries = maxEntries;
	}

	public override set(key: K, value: V): this {
		if (this.has(key)) this.delete(key);
		else if (this.size >= this.maxEntries) {
			const oldest = this.keys().next();
			if (!oldest.done) this.delete(oldest.value);
		}
		return super.set(key, value);
	}
}
