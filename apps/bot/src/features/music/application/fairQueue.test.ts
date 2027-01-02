import { describe, expect, it } from 'vitest';
import { arrangeQueue, type ArrangeQueueOptions } from './fairQueue.ts';

// A name is the requester's letter plus a number. "r" is a recommendation, which nobody asked for.
const requesterOf = (track: string) => (track.startsWith('r') ? null : track[0]!);

function add(existing: string[], added: string[], options: Partial<ArrangeQueueOptions<string>> = {}): string[] {
	return arrangeQueue(existing, added, { fair: true, placement: 'end', pinned: 0, currentRequester: null, requesterOf, ...options });
}

describe('arrangeQueue', () => {
	it('두 사람이 번갈아 나오고 지금 곡도 한 차례로 세요', () => {
		expect(add(['A1', 'A2', 'A3'], ['B1', 'B2'], { currentRequester: 'A' })).toEqual(['B1', 'A1', 'B2', 'A2', 'A3']);
	});

	it('세 사람도 차례대로 섞여요', () => {
		const two = add(['A1', 'A2', 'A3'], ['B1', 'B2'], { currentRequester: 'A' });
		expect(add(two, ['C1', 'C2'], { currentRequester: 'A' })).toEqual(['B1', 'C1', 'A1', 'B2', 'C2', 'A2', 'A3']);
	});

	it('셔플이나 직접 옮긴 순서는 다시 정렬하지 않아요', () => {
		expect(add(['A3', 'B2', 'A1', 'B1', 'A2'], ['C1'])).toEqual(['A3', 'B2', 'C1', 'A1', 'B1', 'A2']);
	});

	it('내가 먼저 넣은 곡보다 앞으로 가지 않아요', () => {
		expect(add(['A1', 'A2', 'B1'], ['B2'])).toEqual(['A1', 'A2', 'B1', 'B2']);
	});

	it('추천곡은 차례를 세지 않아요', () => {
		expect(add(['r1', 'A1', 'r2', 'A2'], ['B1'])).toEqual(['r1', 'A1', 'r2', 'B1', 'A2']);
	});

	it('꺼져 있으면 맨 뒤에 붙여요', () => {
		expect(add(['A1', 'A2'], ['B1'], { fair: false })).toEqual(['A1', 'A2', 'B1']);
	});

	it('바로 다음은 고정된 맨 앞 곡 뒤에 넣어요', () => {
		expect(add(['A1', 'A2'], ['B1'], { placement: 'next' })).toEqual(['B1', 'A1', 'A2']);
		expect(add(['A1', 'A2'], ['B1'], { placement: 'next', pinned: 1 })).toEqual(['A1', 'B1', 'A2']);
		expect(add(['A1', 'A2', 'A3'], ['B1'], { pinned: 2 })).toEqual(['A1', 'A2', 'B1', 'A3']);
	});
});
