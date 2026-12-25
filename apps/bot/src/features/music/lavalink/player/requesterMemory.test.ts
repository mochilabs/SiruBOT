import { describe, expect, it } from 'vitest';
import type { Track } from 'lavalink-client';
import { RequesterMemory } from './requesterMemory.ts';

const track = (identifier: string, requester?: unknown, title = '봄꿈') =>
	({ info: { identifier, title, author: '네네코 마시로', duration: 195_000, sourceName: 'youtube' }, requester }) as unknown as Track;

describe('RequesterMemory', () => {
	it('같은 곡을 마지막에 신청한 사람을 찾아요', () => {
		const memory = new RequesterMemory();
		memory.remember(track('a', { id: 'first' }));
		memory.remember(track('a', { id: 'second' }));
		expect(memory.find(track('a'))).toEqual({ id: 'second' });
	});

	it('서버가 다른 영상으로 바꿔 틀어도 곡명, 가수, 길이가 같으면 찾아요', () => {
		const memory = new RequesterMemory();
		memory.remember(track('a', { id: 'user' }));
		expect(memory.find(track('b'))).toEqual({ id: 'user' });
		expect(memory.find(track('c', undefined, '다른 곡'))).toBeUndefined();
	});

	it('오래된 곡부터 잊어서 끝없이 커지지 않아요', () => {
		const memory = new RequesterMemory();
		for (let index = 0; index < 2_000; index++) memory.remember(track(`id-${index}`, { id: `user-${index}` }, `곡 ${index}`));
		expect(memory.find(track('id-0', undefined, '곡 0'))).toBeUndefined();
		expect(memory.find(track('id-1999', undefined, '곡 1999'))).toEqual({ id: 'user-1999' });
	});
});
