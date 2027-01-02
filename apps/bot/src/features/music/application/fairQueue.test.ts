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

	it('내 곡이 나오는 중에 또 넣어도 다른 사람이 두 번 연달아 나오지 않아요', () => {
		expect(add(['A1', 'A2', 'A3'], ['B2'], { currentRequester: 'B' })).toEqual(['A1', 'B2', 'A2', 'A3']);
		expect(add(['A1', 'A2', 'A3', 'A4'], ['B2', 'B3'], { currentRequester: 'B' })).toEqual(['A1', 'B2', 'A2', 'B3', 'A3', 'A4']);
	});

	it('한 곡씩 넣는 동안에는 남이 기다리는데 같은 사람이 이어서 나오지 않아요', () => {
		let seed = 11;
		const random = (max: number) => (seed = (seed * 48_271) % 2_147_483_647) % max;
		for (let round = 0; round < 500; round++) {
			let queue: string[] = [];
			let current = 'A0';
			for (let step = 1; step < 16; step++) {
				if (random(4) === 0) current = queue.shift() ?? current;
				else queue = add(queue, [`${'ABCD'[random(4)]}${step}`], { currentRequester: current[0]! });
				const order = [current, ...queue].map((track) => track[0]!);
				const unfair = order.some((who, at) => at > 0 && who === order[at - 1] && order.slice(at + 1).some((other) => other !== who));
				expect(unfair, order.join('')).toBe(false);
			}
		}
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
