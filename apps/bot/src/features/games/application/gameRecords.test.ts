import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => ({
	db: {
		user: { upsert: vi.fn() },
		gameRecord: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() }
	}
}));

import { createGameRecords } from './gameRecords.ts';

const { getGuessBest, getRpsStats } = createGameRecords({ db: db as never });

beforeEach(() => {
	vi.clearAllMocks();
	db.gameRecord.findMany.mockResolvedValue([]);
	db.gameRecord.findFirst.mockResolvedValue(null);
	db.gameRecord.create.mockResolvedValue({});
	db.user.upsert.mockResolvedValue({});
});

describe('getRpsStats (연승·최고 연승 집계)', () => {
	it('최근 기록 순서대로 승패무를 집계하고 맨 앞 연승을 스티reak로 본다', async () => {
		db.gameRecord.findMany.mockResolvedValue([
			{ result: 'win' },
			{ result: 'win' },
			{ result: 'win' },
			{ result: 'loss' },
			{ result: 'win' },
			{ result: 'draw' }
		]);

		await expect(getRpsStats('u1')).resolves.toEqual({ wins: 4, losses: 1, draws: 1, streak: 3, best: 3 });
	});

	it('연승이 끊겼으면 최신 연승은 0이지만 과거의 긴 연승은 best로 남는다', async () => {
		db.gameRecord.findMany.mockResolvedValue([{ result: 'loss' }, { result: 'win' }, { result: 'win' }, { result: 'win' }, { result: 'win' }]);

		await expect(getRpsStats('u1')).resolves.toMatchObject({ streak: 0, best: 4 });
	});
});

describe('getGuessBest (숫자맞히기 개인 최고 기록)', () => {
	it('여러 기록 중 시도 횟수 최솟값을 고른다', async () => {
		db.gameRecord.findMany.mockResolvedValue([{ meta: { attempts: 5 } }, { meta: { attempts: 2 } }, { meta: { attempts: 9 } }]);

		await expect(getGuessBest('u1')).resolves.toBe(2);
	});

	it('깨진 meta(0 이하·정수 아님·형식 불일치)는 걸러내고 유효값만 본다', async () => {
		db.gameRecord.findMany.mockResolvedValue([
			{ meta: { attempts: 0 } },
			{ meta: { attempts: 1.5 } },
			{ meta: { attempts: '3' } },
			{ meta: null },
			{ meta: { attempts: 4 } }
		]);

		await expect(getGuessBest('u1')).resolves.toBe(4);
	});

	it('유효한 기록이 없으면 null을 반환한다', async () => {
		db.gameRecord.findMany.mockResolvedValue([]);

		await expect(getGuessBest('u1')).resolves.toBeNull();
	});
});
