import {
	MEMBER_GREETING_STATE_CHANNEL_PREFIX,
	ManagedRedisSubscriber,
	memberGreetingStateEvent,
	memberGreetingTestStateSchema,
	type GreetingTestResult
} from '@sirubot/utils';
import { resolveRedisSigning, unwrapRedisMessage } from '@sirubot/utils/redisEnvelope';

import { sharedCache } from '../utils/cache.ts';
import { getLogger } from '../utils/logger.ts';
import { BoundedMap } from '@sirubot/utils/boundedMap';

const logger = getLogger('memberGreetingHub');

const MAX_ENTRIES = 5_000;
const CHANNEL_PATTERN = memberGreetingStateEvent.pattern;

export { memberGreetingTestStateSchema, type GreetingTestResult };

interface Entry {
	result: GreetingTestResult;
	receivedAt: number;
}

function parsePayload(message: string): GreetingTestResult | null {
	try {
		const result = memberGreetingTestStateSchema.safeParse(JSON.parse(message));
		if (!result.success) {
			logger.debug(`Malformed member greeting state: ${result.error.issues[0]?.message ?? 'invalid shape'}`);
			return null;
		}
		return result.data;
	} catch (error) {
		logger.debug(`Malformed member greeting state: ${error instanceof Error ? error.message : String(error)}`);
		return null;
	}
}

const results = new BoundedMap<string, Entry>(MAX_ENTRIES);

export function handleMemberGreetingStateMessage(message: string, channel: string): void {
	if (!channel.startsWith(MEMBER_GREETING_STATE_CHANNEL_PREFIX)) return;
	const guildId = channel.slice(MEMBER_GREETING_STATE_CHANNEL_PREFIX.length);
	if (!guildId) return;

	// Read signing config per message so tests can swap env; reject unsigned frames when set.
	const { body, reason } = unwrapRedisMessage(resolveRedisSigning(process.env), channel, message);
	if (body === null) {
		logger.warn(`Rejected member greeting state from ${channel} with invalid signature (${reason})`);
		return;
	}

	const payload = parsePayload(body);
	if (!payload) return;

	results.set(guildId, { result: payload, receivedAt: Date.now() });
}

let subscriber: ManagedRedisSubscriber | null = null;

export async function startMemberGreetingHub(redisUrl: string | undefined): Promise<void> {
	if (!redisUrl) {
		logger.warn('REDIS_URL is not set, member greeting hub will not receive test results');
		return;
	}
	await subscriber?.stop();
	subscriber = new ManagedRedisSubscriber({
		name: 'member greeting hub',
		url: redisUrl,
		logger,
		createClient: () => sharedCache.getClient()?.duplicate() ?? null,
		bindings: [{ channel: CHANNEL_PATTERN, pattern: true, onMessage: (raw, channel = '') => handleMemberGreetingStateMessage(raw, channel) }]
	});
	await subscriber.start();
}

export async function stopMemberGreetingHub(): Promise<void> {
	const current = subscriber;
	subscriber = null;
	await current?.stop();
}

export function getGreetingTestResult(guildId: string): { found: false } | ({ found: true } & GreetingTestResult) {
	const entry = results.get(guildId);
	if (!entry) return { found: false };
	return { found: true, ...entry.result };
}
