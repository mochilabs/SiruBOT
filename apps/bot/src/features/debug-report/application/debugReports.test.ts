import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDebugReport } from './debugReport.ts';
import { createDebugReports, DEBUG_COOLDOWN_SECONDS, DEBUG_DAILY_LIMIT, formatDebugCode, parseDebugCode } from './debugReports.ts';
import type { CacheStore } from '../../../lib/cacheStore.ts';

const USER = '100000000000000001';
const HERE = { userId: USER, guildId: 'A' };

/** 만료까지 흉내 내는 메모리 저장소예요. */
function memoryStore() {
	const values = new Map<string, { value: string; until: number }>();
	const state = { ready: true, dropWrites: false };
	const read = (key: string) => {
		const entry = values.get(key);
		return entry && entry.until > Date.now() ? entry.value : null;
	};
	const write = (key: string, value: string, ttl: number) => void values.set(key, { value, until: Date.now() + ttl * 1000 });
	const store: CacheStore = {
		isReady: () => state.ready,
		get: async (key) => read(key),
		set: async (key, value, ttl) => (state.dropWrites ? undefined : write(key, value, ttl)),
		delete: async (key) => void values.delete(key),
		claim: async (key, ttl, value = '1') => {
			if (read(key) !== null) return false;
			write(key, value, ttl);
			return true;
		},
		increment: async (key, ttl) => {
			const next = Number(read(key) ?? 0) + 1;
			write(key, String(next), ttl);
			return next;
		},
		decrement: async (key, ttl) => write(key, String(Number(read(key) ?? 0) - 1), ttl)
	};
	return { store, state, keys: () => [...values.keys()], raw: () => [...values.values()].map(({ value }) => value) };
}

const collect = vi.fn(() => buildDebugReport({ 재생: () => ({ 볼륨: 10 }) }));

beforeEach(() => {
	vi.useFakeTimers({ now: new Date('2026-12-29T03:00:00Z') });
	collect.mockClear();
	return () => vi.useRealTimers();
});

describe('디버그 코드 만들기와 열기', () => {
	it('받은 코드로 만들 때의 상태를 그대로 열어요', async () => {
		const reports = createDebugReports(memoryStore());
		const issue = await reports.issue(HERE, collect);
		if (issue.kind !== 'issued') throw new Error(issue.kind);
		expect(await reports.open(`코드는 \`${formatDebugCode(issue.code).toLowerCase()}\` 이에요`)).toMatchObject({
			kind: 'found',
			code: issue.code,
			report: { createdAt: '2026-12-29T03:00:00.000Z', sections: { 재생: { 볼륨: 10 } } }
		});
	});

	it('저장한 내용에 사용자 ID가 없어요', async () => {
		const memory = memoryStore();
		await createDebugReports(memory).issue(HERE, collect);
		expect(memory.raw().join()).not.toContain(USER);
		expect(memory.keys().filter((key) => key.includes(':code:') && key.includes(USER))).toEqual([]);
	});

	it('1분 안에 다시 쓰면 새로 모으지 않고 방금 만든 코드를 보여줘요', async () => {
		const reports = createDebugReports(memoryStore());
		const first = await reports.issue(HERE, collect);
		const again = await reports.issue(HERE, collect);
		expect(again).toEqual({ kind: 'cooldown', code: (first as { code: string }).code, retryAt: Date.now() + DEBUG_COOLDOWN_SECONDS * 1000 });
		expect(collect).toHaveBeenCalledOnce();

		vi.advanceTimersByTime(DEBUG_COOLDOWN_SECONDS * 1000 + 1);
		expect((await reports.issue(HERE, collect)).kind).toBe('issued');
	});

	it('한 사람의 제한이 다른 사람을 막지 않아요', async () => {
		const reports = createDebugReports(memoryStore());
		await reports.issue(HERE, collect);
		expect((await reports.issue({ ...HERE, userId: '100000000000000002' }, collect)).kind).toBe('issued');
	});

	it('하루 횟수를 다 쓰면 자정까지 막고, 계속 눌러도 모으지 않아요', async () => {
		const reports = createDebugReports(memoryStore());
		for (let count = 0; count < DEBUG_DAILY_LIMIT; count += 1) {
			expect((await reports.issue(HERE, collect)).kind).toBe('issued');
			vi.advanceTimersByTime(DEBUG_COOLDOWN_SECONDS * 1000 + 1);
		}
		const midnight = Date.parse('2026-12-29T15:00:00Z');
		expect(await reports.issue(HERE, collect)).toEqual({ kind: 'daily', retryAt: midnight });
		expect(await reports.issue(HERE, collect)).toEqual({ kind: 'daily', retryAt: midnight });
		expect(collect).toHaveBeenCalledTimes(DEBUG_DAILY_LIMIT);

		vi.setSystemTime(midnight + 1000);
		expect((await reports.issue(HERE, collect)).kind).toBe('issued');
	});

	it('저장하지 못하면 열리지 않는 코드를 주지 않고, 바로 다시 해 볼 수 있어요', async () => {
		const memory = memoryStore();
		const reports = createDebugReports(memory);
		memory.state.dropWrites = true;
		expect(await reports.issue(HERE, collect)).toEqual({ kind: 'unavailable' });
		memory.state.dropWrites = false;
		expect((await reports.issue(HERE, collect)).kind).toBe('issued');
	});

	it('다른 서버에서 쓰면 앞 서버의 코드 대신 새로 만들어요', async () => {
		const reports = createDebugReports(memoryStore());
		const first = await reports.issue(HERE, collect);
		const other = await reports.issue({ ...HERE, guildId: 'B' }, collect);
		expect(other.kind).toBe('issued');
		expect(other).not.toMatchObject({ code: (first as { code: string }).code });
	});

	it('아직 저장하지 않은 코드는 보여주지 않아요', async () => {
		const reports = createDebugReports(memoryStore());
		let finish = () => {};
		const slow = reports.issue(HERE, async () => {
			await new Promise<void>((resolve) => (finish = resolve));
			return collect();
		});
		await vi.advanceTimersByTimeAsync(0);
		expect(await reports.issue(HERE, collect)).toEqual({ kind: 'making' });
		finish();
		expect((await slow).kind).toBe('issued');
		expect((await reports.issue(HERE, collect)).kind).toBe('cooldown');
	});

	it('저장에 실패하거나 모으다 오류가 나면 하루 횟수를 쓰지 않아요', async () => {
		const memory = memoryStore();
		const reports = createDebugReports(memory);
		memory.state.dropWrites = true;
		for (let count = 0; count < DEBUG_DAILY_LIMIT; count += 1) await reports.issue(HERE, collect);
		memory.state.dropWrites = false;
		for (let count = 0; count < DEBUG_DAILY_LIMIT; count += 1) {
			await expect(reports.issue(HERE, () => Promise.reject(new Error('고장')))).rejects.toThrow('고장');
		}
		expect((await reports.issue(HERE, collect)).kind).toBe('issued');
	});

	it('데이터를 지우면 사용자 ID가 든 횟수도 지워요', async () => {
		const memory = memoryStore();
		const reports = createDebugReports(memory);
		await reports.issue(HERE, collect);
		await reports.forgetUser(USER);
		expect(memory.keys().filter((key) => key.includes(':used:'))).toEqual([]);
	});

	it('7일이 지난 코드, 엉뚱한 글, 끊긴 저장소를 나눠서 알려줘요', async () => {
		const memory = memoryStore();
		const reports = createDebugReports(memory);
		const { code } = (await reports.issue(HERE, collect)) as { code: string };
		expect(await reports.open('안녕하세요')).toEqual({ kind: 'invalid' });
		memory.state.ready = false;
		expect(await reports.open(code)).toEqual({ kind: 'unavailable' });
		memory.state.ready = true;
		vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000 + 1);
		expect(await reports.open(code)).toEqual({ kind: 'missing' });
	});
});

describe('parseDebugCode', () => {
	it.each([
		['DBG-ABCD2345', 'ABCD2345'],
		[' dbg abcd2345 ', 'ABCD2345'],
		['ABCD2345', 'ABCD2345'],
		['DBGABCDE', 'DBGABCDE'],
		['my code: DBG-ABCD2345.', 'ABCD2345'],
		['DBG-ABCD23456', null],
		['DBG-ABCD234O', null],
		['', null]
	])('%s', (input, code) => expect(parseDebugCode(input)).toBe(code));
});

describe('buildDebugReport', () => {
	it('한 부분을 읽지 못해도 나머지는 담아요', async () => {
		const report = await buildDebugReport({
			재생: () => {
				throw new Error('플레이어 고장');
			},
			연결: async () => ({ Redis: '연결됨' }),
			설정: () => Promise.reject(new Error('DB 끊김'))
		});
		expect(report.sections).toEqual({
			재생: { '읽지 못함': '플레이어 고장' },
			연결: { Redis: '연결됨' },
			설정: { '읽지 못함': 'DB 끊김' }
		});
	});
});
