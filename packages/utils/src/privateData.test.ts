import { describe, expect, it, vi } from 'vitest';
import { deriveKeyFromSecret, encryptSecret } from './secretBox.ts';
import {
	assertPrivateDataKey,
	ChannelChatHistoryStore,
	openJson,
	openText,
	resolvePrivateDataKeys,
	sealJson,
	sealText,
	UserMemoryStore,
	type ChannelChatHistoryRow,
	type UserMemoryRow
} from './privateData.ts';

const keys = resolvePrivateDataKeys({ DATA_ENCRYPTION_KEY: 'current-data-key', DATA_ENCRYPTION_KEY_PREVIOUS: 'previous-data-key' });
const previousOnly = resolvePrivateDataKeys({ DATA_ENCRYPTION_KEY: 'previous-data-key' });
const noKeys = resolvePrivateDataKeys({});
const DB_NULL = Symbol('DbNull');

function memoryRow(overrides: Partial<UserMemoryRow> = {}): UserMemoryRow {
	return { userId: 'u1', longTerm: null, shortTerm: [], shortTermSummary: null, tidiedAt: null, updatedAt: new Date(0), ...overrides };
}

function memoryDb(rows: UserMemoryRow[]) {
	return {
		userMemory: {
			findUnique: vi.fn(async ({ where }: { where: { userId: string } }) => rows.find((row) => row.userId === where.userId) ?? null),
			findMany: vi.fn(async (args: { cursor?: { userId: string } }) => (args.cursor ? [] : rows)),
			upsert: vi.fn(async (_args: { where: { userId: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => ({})),
			updateMany: vi.fn(async (_args: { where: object; data: Record<string, unknown> }) => ({ count: 1 }))
		}
	};
}

describe('codec', () => {
	it('JSON과 문자열을 봉인하면 원문이 드러나지 않고 다시 열려요', () => {
		const sealed = sealJson({ messages: ['비밀 대화'] }, keys);
		expect(JSON.stringify(sealed)).not.toContain('비밀');
		expect(openJson(sealed, keys)).toEqual({ messages: ['비밀 대화'] });

		const text = sealText('요약', keys);
		expect(text).not.toContain('요약');
		expect(openText(text, keys)).toBe('요약');
	});

	it('평문(옛 행)은 그대로 읽고, 이전 키로 봉인한 값도 읽어요', () => {
		expect(openJson(['legacy'], keys)).toEqual(['legacy']);
		expect(openText('legacy summary', keys)).toBe('legacy summary');
		expect(openJson(sealJson('old', previousOnly), keys)).toBe('old');
	});

	it('복호하지 못하면 JSON은 undefined, 문자열은 null이에요', () => {
		const foreign = resolvePrivateDataKeys({ DATA_ENCRYPTION_KEY: 'someone-else' });
		expect(openJson(sealJson('x', foreign), keys)).toBeUndefined();
		expect(openText(sealText('x', foreign), keys)).toBeNull();
	});

	it('키가 없으면 평문으로 둬요 (개발 환경)', () => {
		expect(sealJson(['a'], noKeys)).toEqual(['a']);
		expect(sealText('a', noKeys)).toBe('a');
	});

	it('프로덕션에서 키가 없거나 약하거나 AUTH_KEY와 같으면 기동을 막아요', () => {
		const strongKey = 'a'.repeat(32);
		const authKey = 'b'.repeat(32);
		expect(() => assertPrivateDataKey({ NODE_ENV: 'production' })).toThrow(/DATA_ENCRYPTION_KEY/);
		expect(() => assertPrivateDataKey({ NODE_ENV: 'production', DATA_ENCRYPTION_KEY: 'k' })).toThrow(/너무 약해요/);
		expect(() => assertPrivateDataKey({ NODE_ENV: 'production', DATA_ENCRYPTION_KEY: 'youshallnotpass' })).toThrow(/너무 약해요/);
		expect(() => assertPrivateDataKey({ NODE_ENV: 'production', DATA_ENCRYPTION_KEY: strongKey, AUTH_KEY: strongKey })).toThrow(/다른 값/);
		for (const keyName of [
			'DATA_API_AUTH_KEY',
			'NOTIFIER_AUTH_KEY',
			'STORAGE_AUTH_KEY',
			'REDIS_AUTH_KEY',
			'TOKEN_ENCRYPTION_KEY',
			'SHARD_MANAGER_AUTH_KEY'
		] as const) {
			expect(() => assertPrivateDataKey({ NODE_ENV: 'production', DATA_ENCRYPTION_KEY: strongKey, [keyName]: strongKey })).toThrow(/다른 값/);
		}
		expect(() =>
			assertPrivateDataKey({
				NODE_ENV: 'production',
				DATA_ENCRYPTION_KEY: strongKey,
				AUTH_KEY: authKey,
				STORAGE_AUTH_KEY: authKey,
				REDIS_AUTH_KEY: authKey,
				TOKEN_ENCRYPTION_KEY: authKey,
				SHARD_MANAGER_AUTH_KEY: authKey
			})
		).not.toThrow();
		expect(() => assertPrivateDataKey({ NODE_ENV: 'development' })).not.toThrow();
	});
});

describe('UserMemoryStore', () => {
	const store = new UserMemoryStore({ keys, dbNull: DB_NULL });

	it('쓸 때 내용 필드를 모두 암호화해요', async () => {
		const db = memoryDb([]);
		await store.write(db, 'u1', { longTerm: '# MEMORY.md 고양이', shortTerm: [{ q: '안녕' }], shortTermSummary: '요약', tidiedAt: new Date(1) });
		const { update, create } = db.userMemory.upsert.mock.calls[0]![0];
		expect(JSON.stringify(update)).not.toMatch(/고양이|안녕|요약/);
		expect(JSON.stringify(create)).not.toMatch(/고양이|안녕|요약/);
		expect(update.tidiedAt).toEqual(new Date(1));
	});

	it('longTerm null은 DbNull로 써요', async () => {
		const db = memoryDb([]);
		await store.update(db, 'u1', { longTerm: null });
		expect(db.userMemory.updateMany.mock.calls[0]![0].data.longTerm).toBe(DB_NULL);
	});

	it('봉인된 행과 평문 행을 같은 모양으로 읽어요', async () => {
		const db = memoryDb([
			memoryRow({
				userId: 'sealed',
				longTerm: sealJson('# MEMORY.md', keys),
				shortTerm: sealJson([{ q: 'q' }], keys),
				shortTermSummary: sealText('s', keys)
			}),
			memoryRow({ userId: 'plain', longTerm: '# MEMORY.md', shortTerm: [{ q: 'q' }], shortTermSummary: 's' })
		]);
		const [sealed, plain] = await Promise.all([store.read(db, 'sealed'), store.read(db, 'plain')]);
		for (const row of [sealed, plain]) {
			expect(row).toMatchObject({ longTerm: '# MEMORY.md', shortTerm: [{ q: 'q' }], shortTermSummary: 's', unreadable: false });
		}
	});

	it('복호하지 못한 행은 빈 값으로 보이고 unreadable로 표시해요', async () => {
		const foreign = resolvePrivateDataKeys({ DATA_ENCRYPTION_KEY: 'someone-else' });
		const db = memoryDb([memoryRow({ longTerm: sealJson('x', foreign) })]);
		expect(await store.read(db, 'u1')).toMatchObject({ longTerm: null, unreadable: true });
	});

	it('resealAll은 평문·옛 키 행만 다시 봉인하고 updatedAt을 유지해요', async () => {
		const updatedAt = new Date('2026-01-01T00:00:00Z');
		const db = memoryDb([
			memoryRow({ userId: 'plain', longTerm: '# MEMORY.md 평문', shortTerm: [{ q: '평문' }], updatedAt }),
			memoryRow({ userId: 'old', longTerm: sealJson('old', previousOnly), shortTerm: sealJson([], previousOnly), updatedAt }),
			memoryRow({ userId: 'current', longTerm: sealJson('ok', keys), shortTerm: sealJson([], keys), updatedAt }),
			memoryRow({ userId: 'lost', longTerm: { $sealed: encryptSecret('x', deriveKeyFromSecret('gone')!) }, updatedAt })
		]);
		const result = await store.resealAll(db);
		expect(result).toEqual({ resealed: 2, unreadable: 1 });
		const calls = db.userMemory.updateMany.mock.calls.map(([args]) => args);
		expect(calls.map((call) => (call.where as { userId: string }).userId)).toEqual(['plain', 'old']);
		expect(JSON.stringify(calls[0]!.data)).not.toContain('평문');
		expect(calls[0]!.data.updatedAt).toEqual(updatedAt);
		expect(openJson(calls[1]!.data.longTerm, resolvePrivateDataKeys({ DATA_ENCRYPTION_KEY: 'current-data-key' }))).toBe('old');
	});

	it('요약이 빈 문자열인 행도 읽고, 키를 바꾸면 새 키로 옮겨요', async () => {
		const row = memoryRow({ longTerm: sealJson('기억', previousOnly), shortTermSummary: sealText('', previousOnly) });
		const db = memoryDb([row]);
		expect(await store.read(db, 'u1')).toMatchObject({ longTerm: '기억', shortTermSummary: '', unreadable: false });
		expect(await store.resealAll(db)).toEqual({ resealed: 1, unreadable: 0 });
	});
});

describe('UserMemoryStore.updateIfUnchanged', () => {
	it('읽은 시점과 같을 때만 쓰고, 버려졌는지 알려 줘요', async () => {
		const db = memoryDb([]);
		const store = new UserMemoryStore({ dbNull: DB_NULL, keys });
		const readAt = new Date(1_000);
		expect(await store.updateIfUnchanged(db, 'u1', readAt, { longTerm: '기억' })).toBe(true);
		expect(db.userMemory.updateMany.mock.calls[0]![0].where).toEqual({ userId: 'u1', updatedAt: readAt });
		db.userMemory.updateMany.mockResolvedValue({ count: 0 });
		expect(await store.updateIfUnchanged(db, 'u1', readAt, { longTerm: '기억' })).toBe(false);
		expect(db.userMemory.upsert).not.toHaveBeenCalled();
	});
});

describe('ChannelChatHistoryStore', () => {
	const store = new ChannelChatHistoryStore({ keys });

	function historyDb(rows: ChannelChatHistoryRow[]) {
		return {
			channelChatHistory: {
				findUnique: vi.fn(
					async ({ where }: { where: { channelId: string } }) => rows.find((row) => row.channelId === where.channelId) ?? null
				),
				findMany: vi.fn(async (args: { cursor?: object }) => (args.cursor ? [] : rows)),
				upsert: vi.fn(
					async (_args: { where: { channelId: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => ({})
				),
				updateMany: vi.fn(async (_args: { where: object; data: Record<string, unknown> }) => ({ count: 1 }))
			}
		};
	}

	it('대화 기록을 암호화해서 쓰고 다시 읽어요', async () => {
		const db = historyDb([]);
		await store.write(db, 'c1', 'g1', { messages: [{ content: '비밀' }] }, null);
		const { create, update } = db.channelChatHistory.upsert.mock.calls[0]![0];
		expect(JSON.stringify([create, update])).not.toContain('비밀');
		expect(create.guildId).toBe('g1');

		const readDb = historyDb([{ channelId: 'c1', guildId: 'g1', messages: create.messages, updatedAt: new Date(0) }]);
		expect(await store.read(readDb, 'c1')).toMatchObject({ messages: { messages: [{ content: '비밀' }] }, unreadable: false });
	});

	it('읽은 뒤 지워지거나 바뀐 기록은 다시 만들지 않아요', async () => {
		const db = historyDb([]);
		const readAt = new Date(1_000);
		expect(await store.write(db, 'c1', 'g1', {}, readAt)).toBeInstanceOf(Date);
		expect(db.channelChatHistory.updateMany.mock.calls[0]![0].where).toEqual({ channelId: 'c1', updatedAt: readAt });
		db.channelChatHistory.updateMany.mockResolvedValue({ count: 0 });
		expect(await store.write(db, 'c1', 'g1', {}, readAt)).toBeNull();
		expect(db.channelChatHistory.upsert).not.toHaveBeenCalled();
	});

	it('resealAll은 평문 기록을 봉인하면서 보존 기간 기준인 updatedAt을 유지해요', async () => {
		const updatedAt = new Date('2026-01-01T00:00:00Z');
		const db = historyDb([{ channelId: 'c1', guildId: null, messages: { messages: ['평문'] }, updatedAt }]);
		expect(await store.resealAll(db)).toEqual({ resealed: 1, unreadable: 0 });
		const { data } = db.channelChatHistory.updateMany.mock.calls[0]![0];
		expect(JSON.stringify(data.messages)).not.toContain('평문');
		expect(data.updatedAt).toEqual(updatedAt);
	});
});
