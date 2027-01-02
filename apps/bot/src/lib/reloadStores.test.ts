import { describe, expect, it, vi } from 'vitest';
import { reloadStores } from './reloadStores.ts';

function makeStore(name: string, broken: string[] = []) {
	const pieces = new Map<string, { location: { name: string; virtual: boolean }; reload: () => Promise<void> }>();
	const add = (piece: string, virtual = false) =>
		pieces.set(piece, {
			location: { name: piece, virtual },
			// Sapphire 스토어처럼 지웠다가 맨 뒤에 다시 넣어요.
			reload: vi.fn(async () => {
				if (broken.includes(piece)) throw new Error('broken');
				pieces.delete(piece);
				add(piece);
			})
		});
	['a', 'b', 'c'].forEach((piece) => add(piece));
	add('builtin', true);
	return { name, values: () => pieces.values() };
}

describe('reloadStores', () => {
	it('조각이 다시 들어와도 한 번씩만 불러오고, 실패한 조각을 알려줘요', async () => {
		const onError = vi.fn();
		const results = await reloadStores([makeStore('commands'), makeStore('listeners', ['b'])], onError);
		expect(results).toEqual([
			{ storeName: 'commands', total: 3, failed: [] },
			{ storeName: 'listeners', total: 3, failed: ['b'] }
		]);
		expect(onError).toHaveBeenCalledExactlyOnceWith('listeners', 'b', expect.any(Error));
	});
});
