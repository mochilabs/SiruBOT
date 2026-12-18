import { giveawayManageRpc, type GiveawayManageRequest } from '@sirubot/utils';
import { getLogger } from '../utils/logger.ts';
import { createRequestReplyHub, type HubFailureReason } from '../utils/requestReplyHub.ts';

const logger = getLogger('giveawayHub');

const TIMEOUT_MS = 15_000;
const PENDING_LIMIT = 50;

export type GiveawayRelayFailureReason = HubFailureReason;

export type GiveawayManageResult =
	{ ok: true; giveawayId?: string; winnerIds?: string[] } | { ok: false; reason: HubFailureReason; message: string | null; code?: string };

const giveawayHub = createRequestReplyHub<typeof giveawayManageRpc, { guildId: string }, GiveawayManageResult>({
	name: 'giveaway manage hub',
	label: 'giveaway manage',
	mismatch: 'guildId mismatch',
	requestLabel: 'Giveaway manage request',
	logger,
	contract: giveawayManageRpc,
	capacity: PENDING_LIMIT,
	matches: (response, meta) => response.guildId === meta.guildId,
	toResult: (response) => {
		const code = (response as { code?: string }).code;
		if (response.error) return { ok: false, reason: 'bot_error', message: response.error, ...(code ? { code } : {}) };
		return { ok: true, giveawayId: response.giveawayId, winnerIds: response.winnerIds };
	},
	timeoutResult: () => ({ ok: false, reason: 'timeout', message: null }),
	unavailableResult: () => ({ ok: false, reason: 'redis_unavailable', message: null })
});

export const startGiveawayHub = (redisUrl: string | undefined): Promise<void> => giveawayHub.start(redisUrl);

export const stopGiveawayHub = (): Promise<void> => giveawayHub.stop();

export function requestGiveawayManage(payload: GiveawayManageRequest): Promise<GiveawayManageResult> {
	return giveawayHub.request({
		requestId: payload.requestId,
		payload,
		meta: { guildId: payload.guildId },
		timeoutMs: TIMEOUT_MS,
		logContext: payload.guildId
	});
}
