import { z } from 'zod';
import { parseEnv } from '@sirubot/app-kit';
import {
	DEFAULT_SHARD_HANDOVER_MS,
	DEFAULT_SHARD_SELF_STOP_MS,
	MAX_SHARD_SELF_STOP_MS,
	MIN_SHARD_SELF_STOP_MS,
	SHARD_HANDOVER_MARGIN_MS,
	SHARD_SHUTDOWN_CAP_MS
} from '@sirubot/shardclient/ws-types';

const shardCountSchema = z.preprocess(
	(val) => {
		if (val === undefined || val === null || val === '') return 'auto';
		if (val === 'auto') return 'auto';
		const num = Number(val);
		return isNaN(num) ? 'auto' : num;
	},
	z.union([z.literal('auto'), z.number().int().positive()])
);

const envObject = z.object({
	PORT: z.coerce.number().default(3001),
	DISCORD_TOKEN: z
		.string()
		.min(1)
		.transform((t) => t.trim()),
	DISCORD_WEBHOOK_URL: z.string().url().optional(),
	SHARD_COUNT: shardCountSchema,
	SHARDS_PER_PROCESS: z.coerce.number().int().positive().default(5),
	// 시작 직후 신규 할당 보류 시간(ms). 상태를 잃은 매니저는 옛 봇이 있는지 모르므로 SHARD_HANDOVER_MS보다 짧게 두어도 그만큼 기다려요.
	ALLOCATION_GRACE_MS: z.coerce.number().int().min(0).default(DEFAULT_SHARD_HANDOVER_MS),
	// 연락이 끊긴 봇의 샤드를 다른 프로세스에 주기까지의 시간(ms).
	SHARD_HANDOVER_MS: z.coerce.number().int().positive().default(DEFAULT_SHARD_HANDOVER_MS),
	// 봇의 SHARD_SELF_STOP_MS와 같은 값. 인계 시간 검증에만 써요.
	SHARD_SELF_STOP_MS: z.coerce.number().int().min(MIN_SHARD_SELF_STOP_MS).max(MAX_SHARD_SELF_STOP_MS).default(DEFAULT_SHARD_SELF_STOP_MS),
	// 봇과 같은 Redis. 없으면 할당을 메모리에만 두고, 재시작할 때마다 ALLOCATION_GRACE_MS를 기다려요.
	REDIS_URL: z.string().min(1).optional(),
	AUTH_KEY: z.string().optional()
});

const envSchema = envObject.superRefine((env, ctx) => {
	const minimum = env.SHARD_SELF_STOP_MS + SHARD_SHUTDOWN_CAP_MS + SHARD_HANDOVER_MARGIN_MS;
	if (env.SHARD_HANDOVER_MS > minimum) return;
	ctx.addIssue({
		code: 'custom',
		path: ['SHARD_HANDOVER_MS'],
		message: `SHARD_HANDOVER_MS must be longer than SHARD_SELF_STOP_MS + ${SHARD_SHUTDOWN_CAP_MS + SHARD_HANDOVER_MARGIN_MS}ms (${minimum})`
	});
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(): Env {
	return parseEnv(envSchema);
}
