/** 만료되는 값을 Redis에 두는 기능이 받는 창구예요. */
export interface CacheStore {
	isReady(): boolean;
	get(key: string): Promise<string | null>;
	set(key: string, value: string, ttlSeconds: number): Promise<void>;
	delete(key: string): Promise<void>;
	/** 아직 없는 키일 때만 넣고 true를 돌려줘요. */
	claim(key: string, ttlSeconds: number, value?: string): Promise<boolean>;
	increment(key: string, ttlSeconds: number): Promise<number>;
	decrement(key: string, ttlSeconds: number): Promise<void>;
}
