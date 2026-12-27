import { securityRpc } from '@sirubot/utils';
import type { SecurityStatus, SecurityRequest } from '@sirubot/utils/security';
import { getLogger } from '../utils/logger.ts';
import { createRequestReplyHub, type HubFailureReason } from '../utils/requestReplyHub.ts';

const TIMEOUT_MS = 10_000;

export type SecurityResult = { ok: true; status: SecurityStatus } | { ok: false; reason: HubFailureReason; message: string | null };

const hub = createRequestReplyHub<typeof securityRpc, { guildId: string }, SecurityResult>({
	name: 'security hub',
	label: 'security',
	mismatch: 'guildId mismatch',
	requestLabel: 'security request',
	logger: getLogger('securityHub'),
	contract: securityRpc,
	capacity: 50,
	matches: (response, meta) => response.guildId === meta.guildId,
	toResult: (response) =>
		response.error || !response.status
			? { ok: false, reason: 'bot_error', message: response.error ?? null }
			: { ok: true, status: response.status },
	timeoutResult: () => ({ ok: false, reason: 'timeout', message: null }),
	unavailableResult: () => ({ ok: false, reason: 'redis_unavailable', message: null })
});

export const startSecurityHub = (redisUrl: string | undefined): Promise<void> => hub.start(redisUrl);
export const stopSecurityHub = (): Promise<void> => hub.stop();

export function requestSecurity(payload: SecurityRequest): Promise<SecurityResult> {
	return hub.request({
		requestId: payload.requestId,
		payload,
		meta: { guildId: payload.guildId },
		timeoutMs: TIMEOUT_MS,
		logContext: payload.guildId
	});
}
