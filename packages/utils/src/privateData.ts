// The only way to read or write the content of UserMemory and ChannelChatHistory (node-only).
// Content is sealed with DATA_ENCRYPTION_KEY (AES-256-GCM); rows written before encryption still read as plaintext.
// privateData.guard.test.ts fails if an app touches these columns through Prisma directly.
import { decryptSecret, decryptsWith, deriveKeyFromSecret, encryptSecret, type SecretBoxKey } from './secretBox.ts';

export interface PrivateDataKeys {
	primary: SecretBoxKey | null;
	candidates: readonly (SecretBoxKey | null)[];
}

type EnvLike = Record<string, string | undefined>;

export function resolvePrivateDataKeys(env: EnvLike = process.env): PrivateDataKeys {
	return {
		primary: deriveKeyFromSecret(env.DATA_ENCRYPTION_KEY),
		candidates: [env.DATA_ENCRYPTION_KEY, env.DATA_ENCRYPTION_KEY_PREVIOUS].map((value) => deriveKeyFromSecret(value))
	};
}

const MIN_PRODUCTION_KEY_LENGTH = 32;
const PLACEHOLDER_KEYS = new Set(['youshallnotpass', 'changeme', 'secret', 'password', 'key']);

/** 프로덕션에서 키 없이 평문으로 쓰지 않고 약한 키나 AUTH_KEY 재사용을 기동 단계에서 막아요. */
export function assertPrivateDataKey(env: EnvLike = process.env): void {
	if (env.NODE_ENV !== 'production') return;
	const key = env.DATA_ENCRYPTION_KEY?.trim() ?? '';
	if (!key) {
		throw new Error('프로덕션에서는 DATA_ENCRYPTION_KEY가 필요해요 (AI 기억과 대화 기록 암호화). AUTH_KEY와 다른 무작위 값을 설정해 주세요.');
	}
	if (PLACEHOLDER_KEYS.has(key.toLowerCase()) || key.length < MIN_PRODUCTION_KEY_LENGTH) {
		throw new Error(`프로덕션에서 DATA_ENCRYPTION_KEY가 너무 약해요 (${MIN_PRODUCTION_KEY_LENGTH}자 이상의 무작위 키가 필요해요).`);
	}
	const authKeys = [
		env.AUTH_KEY,
		env.DATA_API_AUTH_KEY,
		env.NOTIFIER_AUTH_KEY,
		env.STORAGE_AUTH_KEY,
		env.REDIS_AUTH_KEY,
		env.TOKEN_ENCRYPTION_KEY,
		env.SHARD_MANAGER_AUTH_KEY
	]
		.map((value) => value?.trim())
		.filter((value): value is string => Boolean(value));
	if (authKeys.includes(key)) {
		throw new Error('프로덕션에서는 DATA_ENCRYPTION_KEY를 AUTH_KEY 등 다른 키와 다른 값으로 설정해야 해요.');
	}
}

const TEXT_PREFIX = 'enc:v1:';
const JSON_ENVELOPE_KEY = '$sealed';

type SealedJson = { [JSON_ENVELOPE_KEY]: string };

function isSealedJson(value: unknown): value is SealedJson {
	return (
		typeof value === 'object' &&
		value !== null &&
		!Array.isArray(value) &&
		typeof (value as Record<string, unknown>)[JSON_ENVELOPE_KEY] === 'string'
	);
}

export function sealJson(value: unknown, keys: PrivateDataKeys): unknown {
	if (!keys.primary) return value;
	return { [JSON_ENVELOPE_KEY]: encryptSecret(JSON.stringify(value), keys.primary) } satisfies SealedJson;
}

/** 복호하지 못하면 undefined예요. 평문(옛 행)은 그대로 돌려줘요. */
export function openJson(stored: unknown, keys: PrivateDataKeys): unknown {
	if (!isSealedJson(stored)) return stored;
	const plain = decryptSecret(stored[JSON_ENVELOPE_KEY], keys.candidates);
	if (plain === null) return undefined;
	try {
		return JSON.parse(plain) as unknown;
	} catch {
		return undefined;
	}
}

export function sealText(value: string | null, keys: PrivateDataKeys): string | null {
	if (value === null || !keys.primary) return value;
	return `${TEXT_PREFIX}${encryptSecret(value, keys.primary)}`;
}

export function openText(stored: string | null | undefined, keys: PrivateDataKeys): string | null {
	if (typeof stored !== 'string') return null;
	if (!stored.startsWith(TEXT_PREFIX)) return stored;
	return decryptSecret(stored.slice(TEXT_PREFIX.length), keys.candidates);
}

/** 평문이거나 주 키가 아닌 키로 봉인된 값이면 다시 봉인해야 해요. */
export function needsResealJson(stored: unknown, keys: PrivateDataKeys): boolean {
	if (!keys.primary || stored === null || stored === undefined) return false;
	if (!isSealedJson(stored)) return true;
	return !decryptsWith(stored[JSON_ENVELOPE_KEY], keys.primary);
}

export function needsResealText(stored: string | null, keys: PrivateDataKeys): boolean {
	if (!keys.primary || stored === null) return false;
	if (!stored.startsWith(TEXT_PREFIX)) return true;
	return !decryptsWith(stored.slice(TEXT_PREFIX.length), keys.primary);
}

async function resealBatches<TRow>(
	fetchBatch: (cursor: string | undefined, take: number) => PromiseLike<TRow[]>,
	getCursor: (row: TRow) => string,
	resealRow: (row: TRow) => Promise<'skip' | 'unreadable' | number>,
	batchSize: number
): Promise<{ resealed: number; unreadable: number }> {
	let resealed = 0;
	let unreadable = 0;
	let cursor: string | undefined;
	for (;;) {
		const rows = await fetchBatch(cursor, batchSize);
		if (rows.length === 0) break;
		cursor = getCursor(rows[rows.length - 1]!);
		for (const row of rows) {
			const outcome = await resealRow(row);
			if (outcome === 'unreadable') unreadable++;
			else if (typeof outcome === 'number') resealed += outcome;
		}
		if (rows.length < batchSize) break;
	}
	return { resealed, unreadable };
}

// --- UserMemory ---

export interface UserMemoryRow {
	userId: string;
	longTerm: unknown;
	shortTerm: unknown;
	shortTermSummary: string | null;
	tidiedAt: Date | null;
	updatedAt: Date;
}

/** 복호한 값. 복호에 실패한 필드는 비어 있는 것처럼 보여요(null / []). */
export interface UserMemoryData extends UserMemoryRow {
	unreadable: boolean;
}

export interface UserMemoryPatch {
	longTerm?: string | null;
	shortTerm?: unknown[];
	shortTermSummary?: string | null;
	tidiedAt?: Date | null;
}

interface UserMemoryWhereUnique {
	where: { userId: string };
}

/** Prisma `userMemory` 델리게이트 중 저장소가 쓰는 부분만 구조적으로 받아요. */
export interface UserMemoryDelegate {
	findUnique(args: UserMemoryWhereUnique): PromiseLike<UserMemoryRow | null>;
	findMany(args: { where?: object; orderBy?: object | object[]; skip?: number; take?: number; cursor?: object }): PromiseLike<UserMemoryRow[]>;
	upsert(args: UserMemoryWhereUnique & { create: object; update: object }): PromiseLike<unknown>;
	updateMany(args: { where: object; data: object }): PromiseLike<{ count: number }>;
}

export interface UserMemoryDb {
	userMemory: UserMemoryDelegate;
}

export interface PrivateDataStoreOptions {
	keys?: PrivateDataKeys;
	/** `Prisma.DbNull`. utils가 Prisma에 의존하지 않도록 호출하는 앱이 넘겨요. */
	dbNull: unknown;
}

export class UserMemoryStore {
	private readonly keysOverride: PrivateDataKeys | undefined;
	private readonly dbNull: unknown;

	public constructor(options: PrivateDataStoreOptions) {
		this.keysOverride = options.keys;
		this.dbNull = options.dbNull;
	}

	private get keys(): PrivateDataKeys {
		return this.keysOverride ?? resolvePrivateDataKeys();
	}

	public open(row: UserMemoryRow): UserMemoryData {
		const keys = this.keys;
		const longTerm = openJson(row.longTerm, keys);
		const shortTerm = openJson(row.shortTerm, keys);
		const summary = openText(row.shortTermSummary, keys);
		const unreadable =
			(row.longTerm != null && longTerm === undefined) ||
			(row.shortTerm != null && shortTerm === undefined) ||
			(typeof row.shortTermSummary === 'string' && summary === null);
		return {
			...row,
			longTerm: longTerm ?? null,
			shortTerm: Array.isArray(shortTerm) ? shortTerm : [],
			shortTermSummary: summary,
			unreadable
		};
	}

	public async read(db: UserMemoryDb, userId: string): Promise<UserMemoryData | null> {
		const row = await db.userMemory.findUnique({ where: { userId } });
		return row ? this.open(row) : null;
	}

	/** 조건으로 고른 행을 복호해서 돌려줘요. 조건에는 내용 필드를 쓰지 마세요(암호문이라 의미가 없어요). null 여부만 괜찮아요. */
	public async findMany(
		db: UserMemoryDb,
		args: { where?: object; orderBy?: object | object[]; skip?: number; take?: number }
	): Promise<UserMemoryData[]> {
		const rows = await db.userMemory.findMany(args);
		return rows.map((row) => this.open(row));
	}

	public async readMany(db: UserMemoryDb, userIds: readonly string[]): Promise<UserMemoryData[]> {
		if (userIds.length === 0) return [];
		const rows = await db.userMemory.findMany({ where: { userId: { in: [...userIds] } } });
		return rows.map((row) => this.open(row));
	}

	private encodePatch(patch: UserMemoryPatch): Record<string, unknown> {
		const keys = this.keys;
		const data: Record<string, unknown> = {};
		if (patch.longTerm !== undefined) data.longTerm = patch.longTerm === null ? this.dbNull : sealJson(patch.longTerm, keys);
		if (patch.shortTerm !== undefined) data.shortTerm = sealJson(patch.shortTerm, keys);
		if (patch.shortTermSummary !== undefined) data.shortTermSummary = sealText(patch.shortTermSummary, keys);
		if (patch.tidiedAt !== undefined) data.tidiedAt = patch.tidiedAt;
		return data;
	}

	public async write(db: UserMemoryDb, userId: string, patch: UserMemoryPatch): Promise<void> {
		const data = this.encodePatch(patch);
		const create = { userId, shortTerm: sealJson([], this.keys), ...data };
		await db.userMemory.upsert({ where: { userId }, create, update: data });
	}

	/** 기존 행이 있을 때만 갱신해요 (개인정보 삭제처럼 행을 새로 만들면 안 되는 경우). */
	public async update(db: UserMemoryDb, userId: string, patch: UserMemoryPatch): Promise<number> {
		const { count } = await db.userMemory.updateMany({ where: { userId }, data: this.encodePatch(patch) });
		return count;
	}

	/** Writes only if nobody changed or deleted the row since it was read. Returns false when the write was dropped. */
	public async updateIfUnchanged(db: UserMemoryDb, userId: string, readAt: Date, patch: UserMemoryPatch): Promise<boolean> {
		const { count } = await db.userMemory.updateMany({ where: { userId, updatedAt: readAt }, data: this.encodePatch(patch) });
		return count > 0;
	}

	/** 평문·옛 키 행을 주 키로 다시 봉인해요. 복호 못 하는 행은 그대로 둬요. */
	public async resealAll(db: UserMemoryDb, batchSize = 200): Promise<{ resealed: number; unreadable: number }> {
		const keys = this.keys;
		if (!keys.primary) return { resealed: 0, unreadable: 0 };
		return resealBatches(
			(cursor, take) =>
				db.userMemory.findMany({
					orderBy: { userId: 'asc' },
					take,
					...(cursor ? { cursor: { userId: cursor }, skip: 1 } : {})
				}),
			(row) => row.userId,
			async (row) => {
				const stale =
					needsResealJson(row.longTerm, keys) || needsResealJson(row.shortTerm, keys) || needsResealText(row.shortTermSummary, keys);
				if (!stale) return 'skip';
				const opened = this.open(row);
				if (opened.unreadable) return 'unreadable';
				// updatedAt 조건으로, 그 사이 다른 곳에서 쓴 행은 덮어쓰지 않아요.
				const { count } = await db.userMemory.updateMany({
					where: { userId: row.userId, updatedAt: row.updatedAt },
					data: {
						longTerm: opened.longTerm === null ? this.dbNull : sealJson(opened.longTerm, keys),
						shortTerm: sealJson(opened.shortTerm, keys),
						shortTermSummary: sealText(opened.shortTermSummary, keys),
						updatedAt: row.updatedAt
					}
				});
				return count;
			},
			batchSize
		);
	}
}

// --- ChannelChatHistory ---

export interface ChannelChatHistoryRow {
	channelId: string;
	guildId: string | null;
	messages: unknown;
	updatedAt: Date;
}

interface ChannelWhereUnique {
	where: { channelId: string };
}

export interface ChannelChatHistoryDelegate {
	findUnique(args: ChannelWhereUnique): PromiseLike<ChannelChatHistoryRow | null>;
	findMany(args: { orderBy?: object; skip?: number; take?: number; cursor?: object }): PromiseLike<ChannelChatHistoryRow[]>;
	upsert(args: ChannelWhereUnique & { create: object; update: object }): PromiseLike<unknown>;
	updateMany(args: { where: object; data: object }): PromiseLike<{ count: number }>;
}

export interface ChannelChatHistoryDb {
	channelChatHistory: ChannelChatHistoryDelegate;
}

export interface ChannelChatHistoryData extends ChannelChatHistoryRow {
	unreadable: boolean;
}

export class ChannelChatHistoryStore {
	private readonly keysOverride: PrivateDataKeys | undefined;

	public constructor(options: { keys?: PrivateDataKeys } = {}) {
		this.keysOverride = options.keys;
	}

	private get keys(): PrivateDataKeys {
		return this.keysOverride ?? resolvePrivateDataKeys();
	}

	public async read(db: ChannelChatHistoryDb, channelId: string): Promise<ChannelChatHistoryData | null> {
		const row = await db.channelChatHistory.findUnique({ where: { channelId } });
		if (!row) return null;
		const messages = openJson(row.messages, this.keys);
		return { ...row, messages: messages ?? null, unreadable: messages === undefined };
	}

	/**
	 * `readAt` is the `updatedAt` this content is based on, or null when no row existed.
	 * Returns the new `updatedAt`, or null when the row was changed or deleted meanwhile; a deleted row is never recreated.
	 */
	public async write(
		db: ChannelChatHistoryDb,
		channelId: string,
		guildId: string | null,
		messages: unknown,
		readAt: Date | null
	): Promise<Date | null> {
		const updatedAt = new Date();
		const update = { messages: sealJson(messages, this.keys), updatedAt, ...(guildId ? { guildId } : {}) };
		if (readAt) {
			const { count } = await db.channelChatHistory.updateMany({ where: { channelId, updatedAt: readAt }, data: update });
			return count > 0 ? updatedAt : null;
		}
		await db.channelChatHistory.upsert({ where: { channelId }, create: { channelId, ...update, guildId }, update });
		return updatedAt;
	}

	/** Keeps `updatedAt` so a backfill neither breaks a pending `write` nor extends retention. */
	public async setGuild(db: ChannelChatHistoryDb, row: Pick<ChannelChatHistoryRow, 'channelId' | 'updatedAt'>, guildId: string): Promise<void> {
		await db.channelChatHistory.updateMany({
			where: { channelId: row.channelId, updatedAt: row.updatedAt },
			data: { guildId, updatedAt: row.updatedAt }
		});
	}

	public async resealAll(db: ChannelChatHistoryDb, batchSize = 100): Promise<{ resealed: number; unreadable: number }> {
		const keys = this.keys;
		if (!keys.primary) return { resealed: 0, unreadable: 0 };
		return resealBatches(
			(cursor, take) =>
				db.channelChatHistory.findMany({
					orderBy: { channelId: 'asc' },
					take,
					...(cursor ? { cursor: { channelId: cursor }, skip: 1 } : {})
				}),
			(row) => row.channelId,
			async (row) => {
				if (!needsResealJson(row.messages, keys)) return 'skip';
				const messages = openJson(row.messages, keys);
				if (messages === undefined) return 'unreadable';
				const { count } = await db.channelChatHistory.updateMany({
					where: { channelId: row.channelId, updatedAt: row.updatedAt },
					// 보존 기간이 updatedAt 기준이라 재봉인이 시계를 돌려놓지 않게 그대로 둬요.
					data: { messages: sealJson(messages, keys), updatedAt: row.updatedAt }
				});
				return count;
			},
			batchSize
		);
	}
}
