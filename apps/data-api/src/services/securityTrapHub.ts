import { securityTrapRpc } from '@sirubot/utils';
import type { SecurityStatus, SecurityTrapRequest } from '@sirubot/utils/security';
import { getLogger } from '../utils/logger.ts';
import { createRequestReplyHub, type HubFailureReason } from '../utils/requestReplyHub.ts';

const TIMEOUT_MS = 10_000;

export type SecurityTrapResult = { ok: true; status: SecurityStatus } | { ok: false; reason: HubFailureReason; message: string | null };

const hub = createRequestReplyHub<typeof securityTrapRpc, { guildId: string }, SecurityTrapResult>({
	name: 'security trap hub',
	label: 'security trap',
	mismatch: 'guildId mismatch',
	requestLabel: 'security trap request',
	logger: getLogger('securityTrapHub'),
	contract: securityTrapRpc,
	capacity: 50,
	matches: (response, meta) => response.guildId === meta.guildId,
	toResult: (response) =>
		response.error || !response.status
			? { ok: false, reason: 'bot_error', message: response.error ?? null }
			: { ok: true, status: response.status },
	timeoutResult: () => ({ ok: false, reason: 'timeout', message: null }),
	unavailableResult: () => ({ ok: false, reason: 'redis_unavailable', message: null })
});

export const startSecurityTrapHub = (redisUrl: string | undefined): Promise<void> => hub.start(redisUrl);
export const stopSecurityTrapHub = (): Promise<void> => hub.stop();

export function requestSecurityTrap(payload: SecurityTrapRequest): Promise<SecurityTrapResult> {
	return hub.request({
		requestId: payload.requestId,
		payload,
		meta: { guildId: payload.guildId },
		timeoutMs: TIMEOUT_MS,
		logContext: payload.guildId
	});
}
