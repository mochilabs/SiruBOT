import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoEditBudget, planEdit, processEditRate, type EditPlanInput } from './panelEditPlan.ts';

const NOW = 100_000;
const plan = (input: Partial<EditPlanInput>) => planEdit({ reason: 'state', now: NOW, lastEditAt: 0, lastButtonAt: 0, nextCueInMs: null, ...input });

describe('planEdit', () => {
	it('방금 고쳤거나 곧 가사가 바뀌면 진행 시간만 바꾸는 수정은 버려요', () => {
		expect(plan({ reason: 'progress' })).toBe(NOW + 300);
		expect(plan({ reason: 'progress', lastEditAt: NOW - 3_900 })).toBeNull();
		expect(plan({ reason: 'progress', nextCueInMs: 2_400 })).toBeNull();
		expect(plan({ reason: 'progress', nextCueInMs: 2_600 })).toBe(NOW + 300);
	});

	it('시간 이동 같은 상태 변화는 버리지 않고 직전 수정과만 띄워요', () => {
		expect(plan({ lastEditAt: NOW - 100, nextCueInMs: 500 })).toBe(NOW + 1_150);
		expect(plan({ lastEditAt: NOW - 5_000 })).toBe(NOW + 300);
	});

	it('버튼은 바로 고치고, 버튼끼리만 모아요', () => {
		expect(plan({ reason: 'button', lastEditAt: NOW - 10 })).toBe(NOW);
		expect(plan({ reason: 'button', lastButtonAt: NOW - 250 })).toBe(NOW + 1_000);
	});

	it('가사는 기다리지 않지만 직전 수정과 띄워요', () => {
		expect(plan({ reason: 'lyric' })).toBe(NOW);
		expect(plan({ reason: 'lyric', lastEditAt: NOW - 250 })).toBe(NOW + 1_000);
	});
});

describe('봇 전체 몫', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('맡은 샤드 비율로 나누고, 적어도 1초에 한 번은 써요', () => {
		expect(processEditRate(undefined)).toBe(25);
		expect(processEditRate({ shardIds: [0, 1], shardCount: 10 })).toBe(5);
		expect(processEditRate({ shardIds: [0], shardCount: 100 })).toBe(1);
	});

	it('넘치면 거절하고 시간이 지나면 다시 채워요', () => {
		const budget = new AutoEditBudget(2);
		expect([budget.tryTake(), budget.tryTake(), budget.tryTake()]).toEqual([true, true, false]);
		vi.advanceTimersByTime(500);
		expect([budget.tryTake(), budget.tryTake()]).toEqual([true, false]);
		vi.advanceTimersByTime(60_000);
		expect([budget.tryTake(), budget.tryTake(), budget.tryTake()]).toEqual([true, true, false]);
	});
});
