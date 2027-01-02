import { z } from 'zod';
import { authKeyChain, parseEnv } from '@sirubot/app-kit';

// z.coerce.boolean() would read the string 'false' as true.
const flag = z
	.enum(['true', 'false'])
	.default('true')
	.transform((value) => value === 'true');

const envSchema = z
	.object({
		PORT: z.coerce.number().default(3005),
		CHART_REFRESH_MINUTES: z.coerce.number().int().min(30).default(60),
		OUTBOUND_PROXY_URLS: z.string().default('direct'),
		LYRICS_LRCLIB_ENABLED: flag,
		LYRICS_CAPTIONS_ENABLED: flag,
		LYRICS_NETEASE_ENABLED: flag,
		LYRICS_LRCMUX_ENABLED: flag,
		DATABASE_URL: z.string().optional(),
		CRAWLER_AUTH_KEY: z.string().optional(),
		AUTH_KEY: z.string().optional()
	})
	.transform((env) => ({ ...env, crawlerAuthKey: authKeyChain(env.CRAWLER_AUTH_KEY, env.AUTH_KEY) }));

export type Env = z.infer<typeof envSchema>;

export function validateEnv(): Env {
	return parseEnv(envSchema);
}
