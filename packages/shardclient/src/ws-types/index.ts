import { z } from 'zod';

const MAX_SHARD_IDS = 1024;

// 같은 샤드가 두 프로세스에서 돌지 않으려면: 인계 시간 > 자가 종료 + 종료 상한 + 여유.
/** 마지막으로 ACK된 하트비트를 보낸 뒤 봇이 스스로 종료를 시작하는 시간. 짧은 매니저 재시작은 견뎌야 해요. */
export const DEFAULT_SHARD_SELF_STOP_MS = 60_000;
export const MIN_SHARD_SELF_STOP_MS = 45_000;
export const MAX_SHARD_SELF_STOP_MS = 600_000;
/** 자가 종료 뒤 게이트웨이가 닫히기까지의 상한 (Docker 기본 SIGKILL 10초). */
export const SHARD_SHUTDOWN_CAP_MS = 10_000;
export const SHARD_HANDOVER_MARGIN_MS = 10_000;
/** 연락이 끊긴 프로세스의 샤드를 마지막 하트비트부터 다른 프로세스에 주지 않는 시간. */
export const DEFAULT_SHARD_HANDOVER_MS = 90_000;
/** 게이트웨이를 닫고 샤드를 내놓았다는 WebSocket 종료 코드. 이때만 바로 인계해요. */
export const SHARDS_RELEASED_CLOSE_CODE = 4100;

export enum WsOp {
	HELLO = 'HELLO',
	IDENTIFY = 'IDENTIFY',
	IDENTIFY_ACK = 'IDENTIFY_ACK',

	HEARTBEAT = 'HEARTBEAT',
	HEARTBEAT_ACK = 'HEARTBEAT_ACK',

	SHARD_STATUS = 'SHARD_STATUS',
	SHARD_STATS = 'SHARD_STATS'
}

export interface WsMessage<T = unknown> {
	op: WsOp;
	payload: T;
}

export const HelloPayloadSchema = z.object({
	shardCount: z.number(),
	shardsPerProcess: z.number(),
	heartbeatInterval: z.number()
});

export type HelloPayload = z.infer<typeof HelloPayloadSchema>;

const shardIdSchema = z.number().int().nonnegative();
const shardIdsSchema = z.array(shardIdSchema).max(MAX_SHARD_IDS);

export const IdentifyPayloadSchema = z.object({
	token: z.string(),
	shardIds: shardIdsSchema.optional(),
	hostname: z.string().max(255).optional(),
	/** 프로세스마다 고유해요. 반쯤 끊긴 옛 연결을 같은 프로세스가 넘겨받을 때 써요. */
	instanceId: z.string().max(64).optional(),
	selfStopMs: z.number().int().positive().max(MAX_SHARD_SELF_STOP_MS).optional()
});

export type IdentifyPayload = z.infer<typeof IdentifyPayloadSchema>;

export const IdentifyRejectReasonSchema = z.enum(['no_shards', 'invalid_shards', 'invalid_token', 'already_identified']);

export type IdentifyRejectReason = z.infer<typeof IdentifyRejectReasonSchema>;

export const IdentifyAckPayloadSchema = z.object({
	shardIds: z.array(z.number()),
	shardCount: z.number(),
	reason: IdentifyRejectReasonSchema.optional()
});

export type IdentifyAckPayload = z.infer<typeof IdentifyAckPayloadSchema>;

export const HeartbeatPayloadSchema = z.object({
	timestamp: z.number()
});

export type HeartbeatPayload = z.infer<typeof HeartbeatPayloadSchema>;

const shardStatusSchema = z.enum(['ready', 'connecting', 'disconnected', 'errored']);

export type ShardStatus = z.infer<typeof shardStatusSchema>;

export const ShardStatusPayloadSchema = z.object({
	status: shardStatusSchema,
	shardIds: shardIdsSchema
});

export type ShardStatusPayload = z.infer<typeof ShardStatusPayloadSchema>;

export const ShardStatsPayloadSchema = z.object({
	shardIds: shardIdsSchema,
	guilds: z.number().nonnegative(),
	players: z.number().nonnegative(),
	memoryUsage: z.number().nonnegative(),
	uptime: z.number().nonnegative()
});

export type ShardStatsPayload = z.infer<typeof ShardStatsPayloadSchema>;

export const WsMessageSchema = z.discriminatedUnion('op', [
	z.object({ op: z.literal(WsOp.HELLO), payload: HelloPayloadSchema }),
	z.object({ op: z.literal(WsOp.IDENTIFY), payload: IdentifyPayloadSchema }),
	z.object({
		op: z.literal(WsOp.IDENTIFY_ACK),
		payload: IdentifyAckPayloadSchema
	}),
	z.object({ op: z.literal(WsOp.HEARTBEAT), payload: HeartbeatPayloadSchema }),
	z.object({
		op: z.literal(WsOp.HEARTBEAT_ACK),
		payload: HeartbeatPayloadSchema
	}),
	z.object({
		op: z.literal(WsOp.SHARD_STATUS),
		payload: ShardStatusPayloadSchema
	}),
	z.object({
		op: z.literal(WsOp.SHARD_STATS),
		payload: ShardStatsPayloadSchema
	})
]);

export type ParsedWsMessage = z.infer<typeof WsMessageSchema>;
