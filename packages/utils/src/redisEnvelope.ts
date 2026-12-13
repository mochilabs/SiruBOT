// HMAC-SHA256 signed { body, sig } envelope; fail-closed when signingKey is set.
import { createHmac, timingSafeEqual } from 'node:crypto';

const MIN_PRODUCTION_KEY_LENGTH = 32;
const PLACEHOLDER_KEYS = new Set(['youshallnotpass', 'changeme', 'secret', 'password', 'key']);

export function resolveRedisSigningKey(env: Record<string, string | undefined>): string {
	const redisKey = (env.REDIS_AUTH_KEY ?? '').trim();
	const sharedKey = redisKey || (env.AUTH_KEY ?? '').trim();
	if (env.NODE_ENV === 'production') {
		// Unsigned messages would let anyone with Redis access drive the bot, so production refuses to run without a strong key.
		if (!sharedKey) throw new Error('REDIS_AUTH_KEY or AUTH_KEY must be set in production');
		if (PLACEHOLDER_KEYS.has(sharedKey.toLowerCase()) || sharedKey.length < MIN_PRODUCTION_KEY_LENGTH) {
			throw new Error(`프로덕션에서 Redis 서명 키가 너무 약해요 (${MIN_PRODUCTION_KEY_LENGTH}자 이상의 무작위 키가 필요해요).`);
		}
	}
	return sharedKey;
}

export function wrapRedisMessage(signingKey: string, payload: unknown): string {
	const body = JSON.stringify(payload);
	if (!signingKey) return body;
	const sig = createHmac('sha256', signingKey).update(body).digest('hex');
	return JSON.stringify({ body, sig });
}

export function unwrapRedisMessage(signingKey: string, raw: string): string | null {
	if (!signingKey) return raw;
	let envelope: unknown;
	try {
		envelope = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof envelope !== 'object' || envelope === null) return null;
	const { body, sig } = envelope as { body?: unknown; sig?: unknown };
	if (typeof body !== 'string' || typeof sig !== 'string') return null;
	const expected = Buffer.from(createHmac('sha256', signingKey).update(body).digest('hex'), 'utf8');
	const provided = Buffer.from(sig, 'utf8');
	if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
	return body;
}
