import { unwrapRedisMessage, type RedisSigning } from '@sirubot/utils/redisEnvelope';
import type { AppLogger } from './appLogger.ts';

// data-api가 pending 키에 주는 TTL(120초)에 시계 차이를 더한 값이에요.
const PENDING_MAX_AGE_MS = 180_000;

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
