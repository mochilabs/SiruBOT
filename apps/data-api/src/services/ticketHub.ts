import { ticketCloseRpc, type RedisRpcRequestInput } from '@sirubot/utils';
import { getLogger } from '../utils/logger.ts';
import { createRequestReplyHub } from '../utils/requestReplyHub.ts';

type TicketCloseRequest = RedisRpcRequestInput<typeof ticketCloseRpc>;

const logger = getLogger('ticketHub');

// Closing uploads the transcript and deletes the channel, so allow more than the usual relay time.
const TIMEOUT_MS = 20_000;
const PENDING_LIMIT = 50;

export type TicketCloseFailureReason = 'redis_unavailable' | 'timeout' | 'bot_error';

export type TicketCloseResult = { ok: true } | { ok: false; reason: TicketCloseFailureReason; message: string | null };

const ticketHub = createRequestReplyHub<typeof ticketCloseRpc, { guildId: string }, TicketCloseResult>({
	name: 'ticket close hub',
	label: 'ticket close',
	mismatch: 'guildId mismatch',
	requestLabel: 'Ticket close request',
	logger,
	contract: ticketCloseRpc,
	capacity: PENDING_LIMIT,
	matches: (response, meta) => response.guildId === meta.guildId,
	toResult: (response) => {
		if (response.error) return { ok: false, reason: 'bot_error', message: response.error };
		return { ok: true };
	},
	timeoutResult: () => ({ ok: false, reason: 'timeout', message: null }),
	unavailableResult: () => ({ ok: false, reason: 'redis_unavailable', message: null })
});

export async function startTicketHub(redisUrl: string | undefined): Promise<void> {
	if (!redisUrl) {
		logger.warn('REDIS_URL is not set, ticket hub will not receive responses (all requests fail as redis_unavailable)');
		return;
	}
	await ticketHub.start(redisUrl);
}

export async function stopTicketHub(): Promise<void> {
	await ticketHub.stop();
}

export function requestTicketClose(payload: TicketCloseRequest): Promise<TicketCloseResult> {
	return ticketHub.request({
		requestId: payload.requestId,
		payload,
		meta: { guildId: payload.guildId },
		timeoutMs: TIMEOUT_MS,
		logContext: payload.guildId
	});
}
