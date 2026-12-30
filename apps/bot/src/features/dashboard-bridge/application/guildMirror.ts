import {
	GUILD_MIRROR_KINDS,
	GUILD_MIRROR_TTL_SECONDS,
	guildMirrorBucketKey,
	guildMirrorSignName,
	guildShardId,
	type GuildChannelItem,
	type GuildMirrorEntry,
	type GuildMirrorKind,
	type GuildRoleItem
} from '@sirubot/utils';
import { wrapRedisMessage, type RedisSigning } from '@sirubot/utils/redisEnvelope';
import type { Stoppable } from '../../../lib/lifecycle.ts';

const WRITE_DELAY_MS = 1_000;
const HEARTBEAT_MS = 60_000;
const SYNC_CHUNK = 50;

/** Every method resolves to false when Redis did not take the write. */
export interface GuildMirrorStore {
	replace(key: string, chunks: Iterable<Record<string, string>>, ttlSeconds: number): Promise<boolean>;
	set(key: string, fields: Record<string, string>, ttlSeconds: number): Promise<boolean>;
	drop(keys: readonly string[], field: string): Promise<boolean>;
	/** Extends the keys. False also when one of them is gone. */
	keep(keys: readonly string[], ttlSeconds: number): Promise<boolean>;
	announceShardCount(shardCount: number, ttlSeconds: number): Promise<boolean>;
}

export interface GuildLists {
	channels: GuildChannelItem[];
	roles: GuildRoleItem[];
}

export interface GuildMirrorDeps {
	store: GuildMirrorStore;
	signing: RedisSigning;
	shardCount: number;
	getGuildIds: () => Iterable<string>;
	/** null while the guild is unknown or unavailable. */
	readLists: (guildId: string) => GuildLists | null;
	logger: { warn(message: string): unknown; debug(message: string): unknown };
}

export class GuildMirror implements Stoppable {
	public readonly name = 'guildMirror';
	private readonly shards = new Set<number>();
	private readonly stale = new Set<number>();
	private readonly changed = new Set<string>();
	// Writes run one after another: a change made during a full sync must land after it, or the older snapshot wins.
	private tail: Promise<void> = Promise.resolve();
	private writeTimer: ReturnType<typeof setTimeout> | undefined;
	private heartbeatTimer: ReturnType<typeof setInterval> | undefined;
	private stopped = false;

	public constructor(private readonly deps: GuildMirrorDeps) {}

	public syncShard(shardId: number): Promise<void> {
		if (this.stopped) return this.tail;
		this.shards.add(shardId);
		this.heartbeatTimer ??= setInterval(() => void this.heartbeat(), HEARTBEAT_MS).unref();
		return this.enqueue(shardId, () => this.writeShard(shardId));
	}

	/** Drops the copy at once, so readers ask the bot until the new one is written. */
	public guildChanged(guildId: string): void {
		if (this.stopped || this.changed.has(guildId)) return;
		this.changed.add(guildId);
		const shardId = this.shardOf(guildId);
		void this.enqueue(shardId, () => this.deps.store.drop(this.bucketKeys(shardId), guildId));
		this.writeTimer ??= setTimeout(() => void this.writeChanged(), WRITE_DELAY_MS);
	}

	public heartbeat(): Promise<void> {
		for (const shardId of this.shards) {
			void this.enqueue(shardId, async () => {
				if (!this.stale.has(shardId) && (await this.deps.store.keep(this.bucketKeys(shardId), GUILD_MIRROR_TTL_SECONDS))) {
					return this.announce();
				}
				return this.writeShard(shardId);
			});
		}
		return this.tail;
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		clearInterval(this.heartbeatTimer);
		await this.writeChanged();
	}

	private writeChanged(): Promise<void> {
		clearTimeout(this.writeTimer);
		this.writeTimer = undefined;
		const guildIds = [...this.changed];
		this.changed.clear();
		for (const guildId of guildIds) {
			const shardId = this.shardOf(guildId);
			void this.enqueue(shardId, () => this.writeGuild(shardId, guildId));
		}
		return this.tail;
	}

	private enqueue(shardId: number, write: () => Promise<boolean>): Promise<void> {
		this.tail = this.tail.then(async () => {
			try {
				// A lost write leaves an outdated copy behind, so the next heartbeat rewrites the whole shard.
				if (!(await write())) this.stale.add(shardId);
			} catch (error) {
				this.stale.add(shardId);
				this.deps.logger.warn(`[guild-mirror] 샤드 ${shardId} 사본을 쓰지 못했어요: ${error}`);
			}
		});
		return this.tail;
	}

	private async writeGuild(shardId: number, guildId: string): Promise<boolean> {
		const lists = this.deps.readLists(guildId);
		if (!lists) return true;
		for (const kind of GUILD_MIRROR_KINDS) {
			const key = this.bucketKey(shardId, kind);
			if (!(await this.deps.store.set(key, { [guildId]: this.seal(key, guildId, kind, lists) }, GUILD_MIRROR_TTL_SECONDS))) return false;
		}
		return true;
	}

	private async writeShard(shardId: number): Promise<boolean> {
		this.stale.delete(shardId);
		const guildIds = [...this.deps.getGuildIds()].filter((guildId) => this.shardOf(guildId) === shardId);
		for (const kind of GUILD_MIRROR_KINDS) {
			const key = this.bucketKey(shardId, kind);
			if (!(await this.deps.store.replace(key, this.sealedChunks(key, guildIds, kind), GUILD_MIRROR_TTL_SECONDS))) return false;
		}
		this.deps.logger.debug(`[guild-mirror] 샤드 ${shardId}의 서버 ${guildIds.length}개를 새로 썼어요`);
		return this.announce();
	}

	private *sealedChunks(key: string, guildIds: readonly string[], kind: GuildMirrorKind): Generator<Record<string, string>> {
		for (let start = 0; start < guildIds.length; start += SYNC_CHUNK) {
			const fields: Record<string, string> = {};
			for (const guildId of guildIds.slice(start, start + SYNC_CHUNK)) {
				const lists = this.deps.readLists(guildId);
				if (lists) fields[guildId] = this.seal(key, guildId, kind, lists);
			}
			if (Object.keys(fields).length > 0) yield fields;
		}
	}

	private seal(key: string, guildId: string, kind: GuildMirrorKind, lists: GuildLists): string {
		const entry: GuildMirrorEntry = { guildId, [kind]: lists[kind] };
		return wrapRedisMessage(this.deps.signing, guildMirrorSignName(key, guildId), entry);
	}

	private announce(): Promise<boolean> {
		return this.deps.store.announceShardCount(this.deps.shardCount, GUILD_MIRROR_TTL_SECONDS);
	}

	private shardOf(guildId: string): number {
		return guildShardId(guildId, this.deps.shardCount);
	}

	private bucketKey(shardId: number, kind: GuildMirrorKind): string {
		return guildMirrorBucketKey(this.deps.shardCount, shardId, kind);
	}

	private bucketKeys(shardId: number): string[] {
		return GUILD_MIRROR_KINDS.map((kind) => this.bucketKey(shardId, kind));
	}
}
