import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoEditBudget, planEdit, processEditRate, ScreenEditAllowance, type EditPlanInput } from './panelEditPlan.ts';

const NOW = 100_000;
const plan = (input: Partial<EditPlanInput>) =>
	planEdit({ reason: 'state', now: NOW, lastEditAt: 0, lastButtonAt: 0, allowedAt: 0, nextCueInMs: null, ...input });

describe('planEdit', () => {
	it('방금 고쳤거나 곧 가사가 바뀌면 진행 시간만 바꾸는 수정은 버려요', () => {
		expect(plan({ reason: 'progress' })).toBe(NOW + 150);
		expect(plan({ reason: 'progress', lastEditAt: NOW - 8_900 })).toBeNull();
		expect(plan({ reason: 'progress', nextCueInMs: 4_900 })).toBeNull();
		expect(plan({ reason: 'progress', nextCueInMs: 5_100 })).toBe(NOW + 150);
	});

	it('시간 이동 같은 상태 변화는 버리지 않고, 여유가 있으면 직전 수정과 붙어도 바로 고쳐요', () => {
		expect(plan({ lastEditAt: NOW - 100, nextCueInMs: 500 })).toBe(NOW + 150);
		expect(plan({ allowedAt: NOW + 700 })).toBe(NOW + 700);
	});

	it('급하지 않은 변화는 2초까지 쌓아 두고, 그 전에 가사가 바뀌면 거기에 실어요', () => {
		expect(plan({ reason: 'background' })).toBe(NOW + 2_000);
		expect(plan({ reason: 'background', nextCueInMs: 700 })).toBe(NOW + 700);
		expect(plan({ reason: 'background', allowedAt: NOW + 3_000 })).toBe(NOW + 3_000);
	});

	it('버튼은 바로 고치고, 버튼끼리만 모아요', () => {
		expect(plan({ reason: 'button', lastEditAt: NOW - 10 })).toBe(NOW);
		expect(plan({ reason: 'button', lastButtonAt: NOW - 100 })).toBe(NOW + 400);
		expect(plan({ reason: 'button', allowedAt: NOW + 700 })).toBe(NOW + 700);
	});

	it('가사는 기다리지 않지만 직전 수정과 띄워요', () => {
		expect(plan({ reason: 'lyric' })).toBe(NOW);
		expect(plan({ reason: 'lyric', lastEditAt: NOW - 100 })).toBe(NOW + 400);
	});
});

describe('한 화면을 고칠 몫', () => {
	beforeEach(() => vi.useFakeTimers({ now: NOW }));
	afterEach(() => vi.useRealTimers());

	it('네 번까지는 바로, 그 뒤로는 1.1초에 한 번씩 고쳐요', () => {
		const allowance = new ScreenEditAllowance();
		for (let i = 0; i < 4; i++) {
			expect(allowance.nextAt(Date.now(), false)).toBe(NOW);
			allowance.take(Date.now());
		}
		expect(allowance.nextAt(Date.now(), false)).toBe(NOW + 1_100);
		vi.advanceTimersByTime(1_100);
		expect(allowance.nextAt(Date.now(), false)).toBe(Date.now());
	});

	it('저절로 고치는 수정은 버튼 몫을 하나 남겨요', () => {
		const allowance = new ScreenEditAllowance();
		for (let i = 0; i < 3; i++) allowance.take(Date.now());
		expect(allowance.nextAt(Date.now(), false)).toBe(NOW);
		expect(allowance.nextAt(Date.now(), true)).toBe(NOW + 1_100);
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
