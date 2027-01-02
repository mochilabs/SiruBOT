import { z } from 'zod';
import { authKeyChain, parseEnv } from '@sirubot/app-kit';
import { assertPrivateDataKey } from '@sirubot/utils/privateData';
import { getLogger } from '../utils/logger.ts';

const logger = getLogger('env');

// stop_grace_period가 없으면 Docker는 10초 뒤 SIGKILL을 보내요.
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 9_000;

const envSchema = z
	.object({
		NODE_ENV: z.string().optional(),
		PORT: z.coerce.number().default(3004),
		REDIS_URL: z.string().optional(),
		DATABASE_URL: z.string().optional(),
		NOTIFIER_AUTH_KEY: z.string().optional(),
		AUTH_KEY: z.string().optional(),
		NOTIFIER_PUBLIC_URL: z.string().optional(),
		YOUTUBE_HUB_SECRET: z.string().optional(),
		TWITCH_CLIENT_ID: z.string().optional(),
		TWITCH_CLIENT_SECRET: z.string().optional(),
		TWITCH_EVENTSUB_SECRET: z
			.string()
			.refine((value) => value.length === 0 || (value.length >= 20 && value.length <= 100), {
				message: 'TWITCH_EVENTSUB_SECRET는 20~100자여야 해요.'
			})
			.optional(),
		CHZZK_POLLING_ENABLED: z.string().optional(),
		// 웹훅 토큰 암호화 전용 키. 회전 시 옛 값은 DATA_ENCRYPTION_KEY_PREVIOUS에 두면 기동 때 새 키로 재봉인돼요.
		DATA_ENCRYPTION_KEY: z.string().optional(),
		DATA_ENCRYPTION_KEY_PREVIOUS: z.string().optional(),
		SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(DEFAULT_SHUTDOWN_TIMEOUT_MS)
	})
	.transform((env) => ({
		...env,
		notifierAuthKey: authKeyChain(env.NOTIFIER_AUTH_KEY, env.AUTH_KEY),
		notifierPublicUrl: env.NOTIFIER_PUBLIC_URL?.replace(/\/+$/, ''),
		chzzkPollingEnabled: env.CHZZK_POLLING_ENABLED !== 'false'
	}));

export type Env = z.infer<typeof envSchema>;

export function validateEnv(): Env {
	const env = parseEnv(envSchema);
	if (!env.notifierAuthKey) {
		logger.error('NOTIFIER_AUTH_KEY 또는 AUTH_KEY 중 하나는 반드시 설정해야 해요.');
		process.exit(1);
	}
	try {
		assertPrivateDataKey(process.env);
	} catch (error) {
		logger.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
	return env;
}
