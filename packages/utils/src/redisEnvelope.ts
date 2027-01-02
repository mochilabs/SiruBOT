// HMAC-SHA256 envelopes for Redis messages and pending keys. Rejects everything unsigned once a key is set.
import { createHmac, timingSafeEqual } from 'node:crypto';

const MIN_PRODUCTION_KEY_LENGTH = 32;
const PLACEHOLDER_KEYS = new Set(['youshallnotpass', 'changeme', 'secret', 'password', 'key']);

export const REDIS_ENVELOPE_MODES = ['compat', 'v2', 'strict'] as const;
/** compat: v1을 보내고 둘 다 읽어요. v2: v2를 보내고 둘 다 읽어요. strict: v2만 보내고 읽어요. */
export type RedisEnvelopeMode = (typeof REDIS_ENVELOPE_MODES)[number];

export interface RedisSigning {
	readonly key: string;
	/** 검증에만 써요. 키를 바꾸는 동안 두 키로 서명한 메시지를 모두 받아요. */
	readonly previousKey: string;
	readonly mode: RedisEnvelopeMode;
}

/** 서버 간 시계 차이까지 포함한 pub/sub 메시지의 유효 시간이에요. */
export const REDIS_MESSAGE_MAX_AGE_MS = 60_000;
const MAX_CLOCK_SKEW_MS = 60_000;

export type RedisRejectReason = 'malformed' | 'signature' | 'legacy' | 'channel' | 'expired';
export type OpenedRedisMessage = { body: string; reason?: undefined } | { body: null; reason: RedisRejectReason };

export function createRedisSigning(key: string, options: { previousKey?: string; mode?: RedisEnvelopeMode } = {}): RedisSigning {
	return Object.freeze({ key, previousKey: options.previousKey ?? '', mode: options.mode ?? 'compat' });
}

export function resolveRedisSigning(env: Record<string, string | undefined>): RedisSigning {
	const key = (env.REDIS_AUTH_KEY ?? '').trim() || (env.AUTH_KEY ?? '').trim();
	const previousKey = (env.REDIS_AUTH_KEY_PREVIOUS ?? '').trim();
	if (env.NODE_ENV === 'production') {
		// Unsigned messages would let anyone with Redis access drive the bot, so production refuses to run without a strong key.
		if (!key) throw new Error('REDIS_AUTH_KEY or AUTH_KEY must be set in production');
		assertStrongSigningKey(key);
		if (previousKey) assertStrongSigningKey(previousKey);
	}
	return createRedisSigning(key, { previousKey, mode: parseMode(env.REDIS_ENVELOPE_MODE, env.NODE_ENV === 'production') });
}

function assertStrongSigningKey(key: string): void {
	if (PLACEHOLDER_KEYS.has(key.toLowerCase()) || key.length < MIN_PRODUCTION_KEY_LENGTH) {
		throw new Error(`프로덕션에서 Redis 서명 키가 너무 약해요 (${MIN_PRODUCTION_KEY_LENGTH}자 이상의 무작위 키가 필요해요).`);
	}
}

// 오타를 기본값으로 넘기면 strict로 바꿨다고 믿은 채 v1을 계속 받게 돼요.
function parseMode(raw: string | undefined, isProduction: boolean): RedisEnvelopeMode {
	const value = (raw ?? '').trim();
	if (!value) return isProduction ? 'strict' : 'compat';
	const mode = REDIS_ENVELOPE_MODES.find((candidate) => candidate === value);
	if (!mode) throw new Error(`REDIS_ENVELOPE_MODE must be one of ${REDIS_ENVELOPE_MODES.join(', ')}`);
	return mode;
}

function hmac(key: string, content: string): string {
	return createHmac('sha256', key).update(content).digest('hex');
}

// JSON에는 NUL이 그대로 들어갈 수 없어서, 이 문자열의 서명은 v1 본문의 서명으로 쓸 수 없어요.
function v2Content(channel: string, ts: number, body: string): string {
	return `v2\0${channel}\0${ts}\0${body}`;
}

function verify(signing: RedisSigning, content: string, sig: string): boolean {
	const provided = Buffer.from(sig, 'utf8');
	return [signing.key, signing.previousKey].some((key) => {
		if (!key) return false;
		const expected = Buffer.from(hmac(key, content), 'utf8');
		return provided.length === expected.length && timingSafeEqual(provided, expected);
	});
}

/** `channel`에는 퍼블리시할 채널을, Redis에 저장하는 값이면 그 키를 넘겨요. */
export function wrapRedisMessage(signing: RedisSigning, channel: string, payload: unknown, now = Date.now()): string {
	const body = JSON.stringify(payload);
	if (!signing.key) return body;
	if (signing.mode === 'compat') return JSON.stringify({ body, sig: hmac(signing.key, body) });
	return JSON.stringify({ v: 2, ch: channel, ts: now, body, sig: hmac(signing.key, v2Content(channel, now, body)) });
}

export function unwrapRedisMessage(
	signing: RedisSigning,
	channel: string,
	raw: string,
	{ maxAgeMs = REDIS_MESSAGE_MAX_AGE_MS, now = Date.now() }: { maxAgeMs?: number; now?: number } = {}
): OpenedRedisMessage {
	if (!signing.key) return { body: raw };
	const reject = (reason: RedisRejectReason): OpenedRedisMessage => ({ body: null, reason });

	let envelope: unknown;
	try {
		envelope = JSON.parse(raw);
	} catch {
		return reject('malformed');
	}
	if (typeof envelope !== 'object' || envelope === null) return reject('malformed');
	const { v, ch, ts, body, sig } = envelope as Record<string, unknown>;
	if (typeof body !== 'string' || typeof sig !== 'string') return reject('malformed');

	if (v === undefined) {
		if (signing.mode === 'strict') return reject('legacy');
		return verify(signing, body, sig) ? { body } : reject('signature');
	}

	if (v !== 2 || typeof ch !== 'string' || typeof ts !== 'number') return reject('malformed');
	if (!verify(signing, v2Content(ch, ts, body), sig)) return reject('signature');
	if (ch !== channel) return reject('channel');
	const age = now - ts;
	if (age > maxAgeMs || age < -MAX_CLOCK_SKEW_MS) return reject('expired');
	return { body };
}
