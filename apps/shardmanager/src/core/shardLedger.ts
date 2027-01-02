import {
	SHARD_ASSIGNMENTS_KEY,
	SHARD_ASSIGNMENTS_META_FIELD,
	ShardAssignmentSchema,
	ShardAssignmentsMetaSchema,
	releaseShardAssignments,
	type ShardAssignment,
	type ScriptRunner
} from '@sirubot/shardclient/assignments';
import { getLogger } from '../utils/logger.ts';
import type { ShardHold, ShardRegistry } from './shardRegistry.ts';

const logger = getLogger('shardLedger');

/** 마지막 갱신 뒤 이 시간이 지난 기록은 믿지 않아요. 그동안 Redis에 못 남긴 할당이 있을 수 있어요. */
export const LEDGER_TRUST_MS = 90_000;
export const LEDGER_SYNC_INTERVAL_MS = 15_000;
const REDIS_TIMEOUT_MS = 2_000;

// 다른 매니저가 바꾼 필드가 하나라도 있으면 아무것도 쓰지 않아요. ARGV는 (필드, 기대값, 새 값)의 반복이에요.
const RECORD_SCRIPT = `
for i = 1, #ARGV, 3 do
  local current = redis.call('HGET', KEYS[1], ARGV[i])
  if current and current ~= ARGV[i + 1] and current ~= ARGV[i + 2] then return 0 end
end
for i = 1, #ARGV, 3 do
  redis.call('HSET', KEYS[1], ARGV[i], ARGV[i + 2])
end
return 1
`;

export interface LedgerRedis extends ScriptRunner {
	hGetAll(key: string): Promise<Record<string, string>>;
	hSet(key: string, fields: Record<string, string>): Promise<unknown>;
}

export interface ShardLedgerOptions {
	/** 연결되지 않았으면 null. 끊긴 동안 명령이 쌓였다가 나중에 실행되면 안 돼요. */
	getRedis: () => LedgerRedis | null;
	handoverMs: number;
	/** 기록 없이 시작했을 때 새 할당을 미루는 시간. 이 시간이 지나야 기록이 완전하다고 표시해요. */
	graceMs: number;
}

const serialize = ({ instanceId, handoverMs }: ShardAssignment): string => JSON.stringify({ instanceId, handoverMs });

function parseJson(raw: string | undefined): unknown {
	if (raw === undefined) return null;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

/** 샤드 할당을 Redis에 남겨 매니저가 재시작해도 이어 가게 해요. 봇에 샤드를 알리기 전에 기록하는 것이 겹침을 막는 약속이에요. */
export class ShardLedger {
	private readonly options: ShardLedgerOptions;
	private readonly registry: ShardRegistry;
	/** 이 매니저가 Redis에 있다고 아는 값. 다르면 다른 매니저가 쓴 거예요. */
	private readonly seen = new Map<number, string>();
	/** Redis에 남아 있을 수 있는 "믿어도 됨" 표시가 끝나는 시각. */
	private trustedUntil = Date.now() + LEDGER_TRUST_MS;
	private completeAt: number;
	private syncTimer: ReturnType<typeof setInterval> | null = null;
	private syncInFlight: Promise<void> | null = null;
	private syncRequested = false;
	private stopped = false;

	constructor(registry: ShardRegistry, options: ShardLedgerOptions) {
		this.registry = registry;
		this.options = options;
		this.completeAt = Date.now() + options.graceMs;
	}

	/** 매니저가 연결을 받기 전에 한 번 불러요. 기록을 믿을 수 없으면 기존처럼 유예 시간을 기다려요. */
	public async start(): Promise<void> {
		try {
			const fields = await this.run((redis) => redis.hGetAll(SHARD_ASSIGNMENTS_KEY));
			const assignments = this.readAssignments(fields);
			for (const [shardId, raw] of assignments) this.seen.set(shardId, raw);
			if (this.isTrusted(fields)) {
				this.registry.resume(new Map([...assignments].map(([shardId, raw]) => [shardId, this.holdFor(raw)])));
				this.completeAt = Date.now();
				logger.info(`Restored shard assignments from Redis: [${[...assignments.keys()].join(', ')}] still held`);
			} else {
				logger.info('No recent shard assignments in Redis, waiting out the startup grace period');
			}
		} catch (error) {
			logger.warn(`Could not read shard assignments, waiting out the startup grace period: ${String(error)}`);
		}
		await this.sync();
		this.syncTimer = setInterval(() => void this.sync(), LEDGER_SYNC_INTERVAL_MS);
	}

	/** 참일 때만 봇에 샤드를 알려요. */
	public async record(shardIds: number[], assignment: ShardAssignment): Promise<boolean> {
		if (this.stopped) return false;
		const raw = serialize(assignment);
		if (shardIds.every((id) => this.seen.get(id) === raw)) return true;
		try {
			const args = shardIds.flatMap((id) => [String(id), this.seen.get(id) ?? '', raw]);
			const written = await this.run((redis) => redis.eval(RECORD_SCRIPT, { keys: [SHARD_ASSIGNMENTS_KEY], arguments: args }));
			if (Number(written) === 1) {
				for (const id of shardIds) this.seen.set(id, raw);
				return true;
			}
			logger.warn(`Shards [${shardIds.join(', ')}] changed in Redis since the last read, not assigning them`);
			void this.sync();
			return false;
		} catch (error) {
			// 옛 기록이 만료된 뒤라면 재시작한 매니저도 유예 시간을 기다리므로 기록 없이 줘도 안전해요.
			const safe = Date.now() >= this.trustedUntil;
			logger.warn(
				`Could not record shards [${shardIds.join(', ')}] (${safe ? 'assigning without a record' : 'holding back'}): ${String(error)}`
			);
			return safe;
		}
	}

	public async release(instanceId: string, shardIds: number[]): Promise<void> {
		// 종료하면서 닫는 소켓은 봇이 내놓은 것처럼 1005로 보여요. 그 봇들은 아직 샤드를 돌리고 있어요.
		if (this.stopped) return;
		try {
			await this.run((redis) => releaseShardAssignments(redis, instanceId, shardIds));
		} catch (error) {
			logger.warn(`Could not release shards [${shardIds.join(', ')}] in Redis: ${String(error)}`);
		}
	}

	private sync(): Promise<void> {
		if (this.syncInFlight) {
			// 진행 중인 읽기가 방금 바뀐 기록을 놓쳤을 수 있으니 끝난 뒤 한 번 더 읽어요.
			this.syncRequested = true;
			return this.syncInFlight;
		}
		const inFlight = this.runSync().finally(() => {
			if (this.syncInFlight === inFlight) this.syncInFlight = null;
			if (this.syncRequested && !this.stopped) {
				this.syncRequested = false;
				void this.sync();
			}
		});
		this.syncInFlight = inFlight;
		return inFlight;
	}

	private async runSync(): Promise<void> {
		try {
			const fields = await this.run((redis) => redis.hGetAll(SHARD_ASSIGNMENTS_KEY));
			const trusted = this.isTrusted(fields);
			const current = this.readAssignments(fields);
			const updates: Record<string, string> = {};

			for (const [shardId, assignment] of this.registry.getAssignments()) {
				if (current.has(shardId)) continue;
				// 믿을 수 있는 기록에서 방금 사라진 샤드는 봇이 종료하면서 직접 지운 거예요.
				if (trusted && this.seen.has(shardId)) this.registry.dropHold(shardId);
				else updates[shardId] = serialize(assignment);
			}
			for (const [shardId, raw] of current) {
				if (this.seen.get(shardId) !== raw && !this.registry.isAllocated(shardId)) this.registry.hold(shardId, this.holdFor(raw));
			}
			this.seen.clear();
			for (const [shardId, raw] of current) this.seen.set(shardId, raw);

			const validUntil = Date.now() + LEDGER_TRUST_MS;
			const isComplete = Date.now() >= this.completeAt;
			if (isComplete) {
				updates[SHARD_ASSIGNMENTS_META_FIELD] = JSON.stringify({ shardCount: this.registry.getShardCount(), validUntil });
				// 응답을 못 받아도 써졌을 수 있으니 보내기 전에 늘려요.
				this.trustedUntil = validUntil;
			}
			if (Object.keys(updates).length > 0) await this.run((redis) => redis.hSet(SHARD_ASSIGNMENTS_KEY, updates));
		} catch (error) {
			logger.warn(`Could not sync shard assignments with Redis: ${String(error)}`);
		}
	}

	/** 소켓을 닫기 전에 불러요. */
	public async stop(): Promise<void> {
		if (this.stopped) return;
		this.stopped = true;
		if (this.syncTimer) clearInterval(this.syncTimer);
		if (this.syncInFlight) await this.syncInFlight;
		await this.sync();
	}

	private isTrusted(fields: Record<string, string>): boolean {
		const meta = ShardAssignmentsMetaSchema.safeParse(parseJson(fields[SHARD_ASSIGNMENTS_META_FIELD]));
		return meta.success && meta.data.shardCount === this.registry.getShardCount() && meta.data.validUntil > Date.now();
	}

	private readAssignments(fields: Record<string, string>): Map<number, string> {
		const assignments = new Map<number, string>();
		for (let id = 0; id < this.registry.getShardCount(); id++) {
			const raw = fields[id];
			if (raw !== undefined) assignments.set(id, raw);
		}
		return assignments;
	}

	private holdFor(raw: string): ShardHold {
		const record = ShardAssignmentSchema.safeParse(parseJson(raw));
		const assignment = record.success ? record.data : { instanceId: 'unknown', handoverMs: this.options.handoverMs };
		return { until: Date.now() + Math.max(this.options.handoverMs, assignment.handoverMs), assignment };
	}

	private async run<T>(command: (redis: LedgerRedis) => Promise<T>): Promise<T> {
		const redis = this.options.getRedis();
		if (!redis) throw new Error('Redis is not connected');
		let timer: ReturnType<typeof setTimeout> | undefined;
		const timedOut = new Promise<never>((_resolve, reject) => {
			timer = setTimeout(() => reject(new Error(`no answer from Redis within ${REDIS_TIMEOUT_MS}ms`)), REDIS_TIMEOUT_MS);
		});
		try {
			return await Promise.race([command(redis), timedOut]);
		} finally {
			clearTimeout(timer);
		}
	}
}
