import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
	createRedisSigning,
	REDIS_ENVELOPE_MODES,
	REDIS_MESSAGE_MAX_AGE_MS,
	resolveRedisSigning,
	unwrapRedisMessage,
	wrapRedisMessage,
	type RedisEnvelopeMode
} from './redisEnvelope.ts';

const KEY = 'test-redis-signing-key';
const CHANNEL = 'test:request';
const NOW = 1_800_000_000_000;
const PAYLOAD = { requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e', guildId: 'guild-1', userId: 'user-1', kind: 'voice-context' };
const BODY = JSON.stringify(PAYLOAD);
const signing = (mode: RedisEnvelopeMode, key = KEY, previousKey = '') => createRedisSigning(key, { mode, previousKey });
const seal = (mode: RedisEnvelopeMode, channel = CHANNEL, now = NOW) => wrapRedisMessage(signing(mode), channel, PAYLOAD, now);

describe('봉투 형식과 모드', () => {
	it('compat이 보내는 값은 이전 버전과 바이트까지 같아요', () => {
		const sig = createHmac('sha256', KEY).update(BODY).digest('hex');
		expect(seal('compat')).toBe(JSON.stringify({ body: BODY, sig }));
	});

	it.each([
		['compat', 'compat', true],
		['compat', 'v2', true],
		['compat', 'strict', false],
		['v2', 'compat', true],
		['v2', 'v2', true],
		['v2', 'strict', true],
		['strict', 'compat', true],
		['strict', 'v2', true],
		['strict', 'strict', true]
	] as const)('%s가 보낸 메시지를 %s가 읽을 수 있는지: %s', (sender, receiver, readable) => {
		const opened = unwrapRedisMessage(signing(receiver), CHANNEL, seal(sender), { now: NOW });
		expect(opened).toEqual(readable ? { body: BODY } : { body: null, reason: 'legacy' });
	});

	it('키가 없으면 모드와 상관없이 서명 없이 주고받아요', () => {
		for (const mode of REDIS_ENVELOPE_MODES) {
			expect(wrapRedisMessage(signing(mode, ''), CHANNEL, PAYLOAD)).toBe(BODY);
			expect(unwrapRedisMessage(signing(mode, ''), CHANNEL, BODY)).toEqual({ body: BODY });
		}
	});
});

describe('거절', () => {
	it.each(REDIS_ENVELOPE_MODES)('%s: 다른 키, 서명 없는 값, 깨진 값을 거절해요', (mode) => {
		expect(unwrapRedisMessage(signing(mode, 'other-key'), CHANNEL, seal('v2'), { now: NOW })).toEqual({ body: null, reason: 'signature' });
		for (const raw of [BODY, 'not json at all', 'null', JSON.stringify({ body: 1, sig: 'x' }), JSON.stringify({ v: 3, body: BODY, sig: 'x' })]) {
			expect(unwrapRedisMessage(signing(mode), CHANNEL, raw, { now: NOW })).toEqual({ body: null, reason: 'malformed' });
		}
	});

	it('v1 본문이 변조되면 거절해요', () => {
		const envelope = JSON.parse(seal('compat')) as object;
		const tampered = JSON.stringify({ ...envelope, body: JSON.stringify({ ...PAYLOAD, userId: 'attacker' }) });
		expect(unwrapRedisMessage(signing('compat'), CHANNEL, tampered)).toEqual({ body: null, reason: 'signature' });
	});

	it.each([{ body: '{}' }, { ch: 'test:other' }, { ts: NOW + 1 }])('v2의 본문, 채널, 시각 중 하나라도 바꾸면 거절해요: %o', (change) => {
		const tampered = JSON.stringify({ ...(JSON.parse(seal('v2')) as object), ...change });
		expect(unwrapRedisMessage(signing('strict'), 'test:other', tampered, { now: NOW })).toEqual({ body: null, reason: 'signature' });
	});

	it('다른 채널로 옮긴 v2 메시지를 거절해요', () => {
		expect(unwrapRedisMessage(signing('strict'), 'test:other', seal('v2'), { now: NOW })).toEqual({ body: null, reason: 'channel' });
	});

	it('60초가 지났거나 시계 차이보다 앞선 v2 메시지를 거절해요', () => {
		const raw = seal('v2');
		const openAt = (now: number) => unwrapRedisMessage(signing('v2'), CHANNEL, raw, { now });
		expect(openAt(NOW + REDIS_MESSAGE_MAX_AGE_MS)).toEqual({ body: BODY });
		expect(openAt(NOW + REDIS_MESSAGE_MAX_AGE_MS + 1)).toEqual({ body: null, reason: 'expired' });
		expect(openAt(NOW - 60_000)).toEqual({ body: BODY });
		expect(openAt(NOW - 60_001)).toEqual({ body: null, reason: 'expired' });
	});

	it('Redis에 오래 남는 값은 더 긴 수명을 줄 수 있어요', () => {
		const raw = seal('v2', 'some:key');
		expect(unwrapRedisMessage(signing('strict'), 'some:key', raw, { now: NOW + 3_600_000, maxAgeMs: 7_200_000 })).toEqual({ body: BODY });
	});

	it('v2 메시지를 v1처럼 꾸며도 검사를 피할 수 없어요', () => {
		const { sig, ts } = JSON.parse(seal('v2')) as { sig: string; ts: number };
		expect(unwrapRedisMessage(signing('compat'), CHANNEL, JSON.stringify({ body: BODY, sig }))).toEqual({ body: null, reason: 'signature' });
		const opened = unwrapRedisMessage(signing('compat'), CHANNEL, JSON.stringify({ body: `v2\0${CHANNEL}\0${ts}\0${BODY}`, sig }));
		expect(() => JSON.parse(opened.body ?? '')).toThrow();
	});
});

describe('키 교체', () => {
	it('이전 키로 서명한 메시지도 읽지만, 보낼 때는 새 키만 써요', () => {
		for (const mode of ['compat', 'v2'] as const) {
			const rotated = createRedisSigning('new-key', { previousKey: KEY, mode });
			expect(unwrapRedisMessage(rotated, CHANNEL, seal(mode), { now: NOW })).toEqual({ body: BODY });
			const sent = wrapRedisMessage(rotated, CHANNEL, PAYLOAD, NOW);
			expect(unwrapRedisMessage(createRedisSigning('new-key'), CHANNEL, sent, { now: NOW })).toEqual({ body: BODY });
			expect(unwrapRedisMessage(createRedisSigning(KEY), CHANNEL, sent, { now: NOW })).toEqual({ body: null, reason: 'signature' });
		}
	});
});

describe('resolveRedisSigning', () => {
	const STRONG = 'a'.repeat(32);

	it('REDIS_AUTH_KEY를 우선하고, 없으면 AUTH_KEY를 써요', () => {
		expect(resolveRedisSigning({ REDIS_AUTH_KEY: 'redis-key', AUTH_KEY: 'auth-key' })).toEqual({
			key: 'redis-key',
			previousKey: '',
			mode: 'compat'
		});
		expect(resolveRedisSigning({ AUTH_KEY: 'auth-key' }).key).toBe('auth-key');
		expect(resolveRedisSigning({ REDIS_AUTH_KEY: '  ', AUTH_KEY: 'auth-key' }).key).toBe('auth-key');
		expect(resolveRedisSigning({}).key).toBe('');
	});

	it('모드와 이전 키를 읽고, 모르는 모드면 시작을 거부해요', () => {
		expect(resolveRedisSigning({ AUTH_KEY: 'k', REDIS_ENVELOPE_MODE: ' strict ', REDIS_AUTH_KEY_PREVIOUS: ' old ' })).toEqual({
			key: 'k',
			previousKey: 'old',
			mode: 'strict'
		});
		expect(resolveRedisSigning({ REDIS_ENVELOPE_MODE: '' }).mode).toBe('compat');
		expect(() => resolveRedisSigning({ REDIS_ENVELOPE_MODE: 'stirct' })).toThrow(/REDIS_ENVELOPE_MODE/);
	});

	it('프로덕션에서 키가 없거나 약하면 시작을 거부해요', () => {
		const production = (env: Record<string, string>) => () => resolveRedisSigning({ NODE_ENV: 'production', ...env });
		expect(production({})).toThrow();
		expect(production({ AUTH_KEY: 'auth-key' })).toThrow(/너무 약해요/);
		expect(production({ REDIS_AUTH_KEY: 'youshallnotpass' })).toThrow(/너무 약해요/);
		expect(production({ AUTH_KEY: STRONG, REDIS_AUTH_KEY_PREVIOUS: 'weak' })).toThrow(/너무 약해요/);
		const resolved = production({ AUTH_KEY: STRONG })();
		expect(resolved.key).toBe(STRONG);
		expect(resolved.mode).toBe('strict');
	});

	it('프로덕션 기본 모드는 strict이고 v2/compat 오버라이드를 유지해요', () => {
		expect(resolveRedisSigning({ NODE_ENV: 'production', AUTH_KEY: STRONG }).mode).toBe('strict');
		expect(resolveRedisSigning({ NODE_ENV: 'production', AUTH_KEY: STRONG, REDIS_ENVELOPE_MODE: 'v2' }).mode).toBe('v2');
		expect(resolveRedisSigning({ NODE_ENV: 'production', AUTH_KEY: STRONG, REDIS_ENVELOPE_MODE: 'compat' }).mode).toBe('compat');
		expect(resolveRedisSigning({ NODE_ENV: 'development' }).mode).toBe('compat');
	});
});
