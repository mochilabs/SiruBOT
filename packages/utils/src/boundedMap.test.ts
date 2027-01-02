import { describe, expect, it } from 'vitest';
import { BoundedMap } from './boundedMap.ts';

describe('BoundedMap', () => {
	it('evicts the least recently written key once full', () => {
		const map = new BoundedMap<string, number>(2);
		map.set('a', 1);
		map.set('b', 2);
		map.set('a', 3);
		map.set('c', 4);
		expect([...map.keys()]).toEqual(['a', 'c']);
		expect(map.size).toBe(2);
	});
});
