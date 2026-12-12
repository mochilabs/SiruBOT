import { z } from 'zod';
import { authKeyChain, parseEnv } from '@sirubot/app-kit';

const envSchema = z
	.object({
		PORT: z.coerce.number().default(3004),
		REDIS_URL: z.string().optional(),
		DATABASE_URL: z.string().optional(),
		NOTIFIER_AUTH_KEY: z.string().optional(),
		AUTH_KEY: z.string().optional(),
		NOTIFIER_PUBLIC_URL: z.string().optional(),
		YOUTUBE_HUB_SECRET: z.string().optional(),
		TWITCH_CLIENT_ID: z.string().optional(),
		TWITCH_CLIENT_SECRET: z.string().optional(),
		TWITCH_EVENTSUB_SECRET: z.string().optional(),
		CHZZK_POLLING_ENABLED: z.string().optional(),
		// 웹훅 토큰 암호화 전용 키. 회전 시 옛 값은 DATA_ENCRYPTION_KEY_PREVIOUS에 두면 기동 때 새 키로 재봉인돼요.
		DATA_ENCRYPTION_KEY: z.string().optional(),
		DATA_ENCRYPTION_KEY_PREVIOUS: z.string().optional()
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
		console.error('NOTIFIER_AUTH_KEY 또는 AUTH_KEY 중 하나는 반드시 설정해야 해요.');
		process.exit(1);
	}
	if (process.env.NODE_ENV === 'production' && !env.DATA_ENCRYPTION_KEY?.trim()) {
		console.error('프로덕션에서는 웹훅 토큰 암호화용 DATA_ENCRYPTION_KEY를 반드시 설정해야 해요. (AUTH_KEY와 다른 값)');
		process.exit(1);
	}
	return env;
}
