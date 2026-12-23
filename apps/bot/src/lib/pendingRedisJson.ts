import { PENDING_PAYLOAD_TTL_SECONDS } from '@sirubot/utils';
import { unwrapRedisMessage, type RedisSigning } from '@sirubot/utils/redisEnvelope';
import type { AppLogger } from './appLogger.ts';

const CLOCK_SKEW_MS = 60_000;
const PENDING_MAX_AGE_MS = PENDING_PAYLOAD_TTL_SECONDS * 1_000 + CLOCK_SKEW_MS;

export interface PendingRedisStore {
	getCacheValue(key: string): Promise<string | null>;
	deleteCacheValue(key: string): Promise<unknown>;
}

export async function consumeSignedPendingJson<T extends object>(
	store: PendingRedisStore,
	key: string,
	signing: RedisSigning,
	logger: Pick<AppLogger, 'warn' | 'debug'>,
	label: string
): Promise<T | null> {
	let raw: string | null = null;
	try {
		raw = await store.getCacheValue(key);
		// 읽은 즉시 지워요 — 롤링 재시작 중 중복 처리를 막아요
		await store.deleteCacheValue(key);
	} catch (error) {
		logger.warn(`${label} pending 읽기 실패: ${error}`);
	}

	if (!raw) {
		logger.debug(`${label} pending 없음`);
		return null;
	}

	const { body, reason } = unwrapRedisMessage(signing, key, raw, { maxAgeMs: PENDING_MAX_AGE_MS });
	if (body === null) {
		logger.warn(`${label} pending 페이로드 서명 검증 실패 (${reason})`);
		return null;
	}

	try {
		const parsed = JSON.parse(body) as unknown;
		if (typeof parsed === 'object' && parsed !== null) return parsed as T;
	} catch {
		logger.warn(`${label} pending 페이로드 파싱 실패`);
		return null;
	}

	logger.warn(`${label} pending 페이로드 형식 불일치`);
	return null;
}
