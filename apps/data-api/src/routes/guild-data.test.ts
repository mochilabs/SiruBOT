import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { GUILD_SETTINGS_INVALIDATE_CHANNEL, ONBOARDING_INTENTS_SET_CHANNEL } from '@sirubot/utils';
import { createRedisSigning, unwrapRedisMessage } from '@sirubot/utils/redisEnvelope';

const { publish, getClient, set, del } = vi.hoisted(() => ({
	publish: vi.fn(async () => 1),
	getClient: vi.fn(),
	set: vi.fn(async () => 'OK'),
	del: vi.fn(async () => 1)
}));

vi.mock('../utils/cache.ts', () => ({
	sharedCache: {
		getClient
	}
}));

import { registerGuildDataRoutes } from './guild-data.ts';

async function buildApp() {
	const fastify = Fastify({ logger: false });
	registerGuildDataRoutes(fastify);
	return fastify;
}

describe('guild-settings invalidate route', () => {
	const prevKey = process.env.REDIS_AUTH_KEY;

	beforeEach(() => {
		vi.clearAllMocks();
		process.env.REDIS_AUTH_KEY = 'test-signing-key';
		getClient.mockReturnValue({ publish });
	});

	afterEach(() => {
		if (prevKey === undefined) delete process.env.REDIS_AUTH_KEY;
		else process.env.REDIS_AUTH_KEY = prevKey;
	});

	it('reason(music/mixer/panel)과 changedKeys를 서명해 Redis로 발행해요', async () => {
		const fastify = await buildApp();
		const response = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/guild-settings/invalidate',
			payload: { guildId: '123456789', reason: 'music', changedKeys: ['repeat', 'volume'] }
		});
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ ok: true });
		expect(publish).toHaveBeenCalledTimes(1);
		const [channel, raw] = publish.mock.calls[0] as unknown as [string, string];
		expect(channel).toBe(GUILD_SETTINGS_INVALIDATE_CHANNEL);
		expect(JSON.parse(unwrapRedisMessage(createRedisSigning('test-signing-key'), channel, raw).body!)).toEqual({
			guildId: '123456789',
			reason: 'music',
			changedKeys: ['repeat', 'volume']
		});
		await fastify.close();
	});

	it('changedKeys가 비어 있으면 페이로드에서 생략해요', async () => {
		const fastify = await buildApp();
		const response = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/guild-settings/invalidate',
			payload: { guildId: '123456789', changedKeys: [] }
		});
		expect(response.statusCode).toBe(200);
		const [channel, raw] = publish.mock.calls[0] as unknown as [string, string];
		expect(JSON.parse(unwrapRedisMessage(createRedisSigning('test-signing-key'), channel, raw).body!)).toEqual({ guildId: '123456789' });
		await fastify.close();
	});

	it('허용되지 않은 reason이나 잘못된 changedKeys는 400으로 거부해요', async () => {
		const fastify = await buildApp();
		const badReason = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/guild-settings/invalidate',
			payload: { guildId: '123456789', reason: 'unknown' }
		});
		const badKeys = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/guild-settings/invalidate',
			payload: { guildId: '123456789', changedKeys: [''] }
		});
		expect(badReason.statusCode).toBe(400);
		expect(badKeys.statusCode).toBe(400);
		expect(publish).not.toHaveBeenCalled();
		await fastify.close();
	});
});

describe('onboarding intents route', () => {
	const prevKey = process.env.REDIS_AUTH_KEY;

	beforeEach(() => {
		vi.clearAllMocks();
		process.env.REDIS_AUTH_KEY = 'test-signing-key';
		getClient.mockReturnValue({ publish });
	});

	afterEach(() => {
		if (prevKey === undefined) delete process.env.REDIS_AUTH_KEY;
		else process.env.REDIS_AUTH_KEY = prevKey;
	});

	it('목적을 서명해 온보딩 채널로 발행하고 204를 반환해요', async () => {
		const fastify = await buildApp();
		const response = await fastify.inject({
			method: 'POST',
			url: '/v1/guilds/123456789012345678/onboarding/intents',
			payload: { intents: ['music', 'community'] }
		});
		expect(response.statusCode).toBe(204);
		expect(publish).toHaveBeenCalledTimes(1);
		const [channel, raw] = publish.mock.calls[0] as unknown as [string, string];
		expect(channel).toBe(ONBOARDING_INTENTS_SET_CHANNEL);
		expect(JSON.parse(unwrapRedisMessage(createRedisSigning('test-signing-key'), channel, raw).body!)).toEqual({
			guildId: '123456789012345678',
			intents: ['music', 'community']
		});
		await fastify.close();
	});

	it('길드 ID가 17~20자리 숫자가 아니거나 목적이 제한을 넘으면 400으로 거부해요', async () => {
		const fastify = await buildApp();
		const badGuild = await fastify.inject({
			method: 'POST',
			url: '/v1/guilds/abc/onboarding/intents',
			payload: { intents: ['music'] }
		});
		const tooMany = await fastify.inject({
			method: 'POST',
			url: '/v1/guilds/123456789012345678/onboarding/intents',
			payload: { intents: Array.from({ length: 9 }, (_, i) => `i${i}`) }
		});
		const tooLong = await fastify.inject({
			method: 'POST',
			url: '/v1/guilds/123456789012345678/onboarding/intents',
			payload: { intents: ['x'.repeat(33)] }
		});
		expect(badGuild.statusCode).toBe(400);
		expect(tooMany.statusCode).toBe(400);
		expect(tooLong.statusCode).toBe(400);
		expect(publish).not.toHaveBeenCalled();
		await fastify.close();
	});
});

describe('pending slot rollback on publish failure', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		set.mockResolvedValue('OK');
		del.mockResolvedValue(1);
		publish.mockResolvedValue(1);
		getClient.mockReturnValue({ publish, set, del });
	});

	it('bot-profile/set에서 publish 실패 시 pending 키를 삭제해 재시도가 가능하게 해요', async () => {
		const fastify = await buildApp();
		publish.mockRejectedValueOnce(new Error('redis down'));
		const failed = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/bot-profile/set',
			payload: { guildId: '123456789012345678', nickname: '시루' }
		});
		expect(failed.statusCode).toBe(500);
		expect(del).toHaveBeenCalledWith('sirubot:bot-profile:pending:123456789012345678');

		const retried = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/bot-profile/set',
			payload: { guildId: '123456789012345678', nickname: '시루' }
		});
		expect(retried.statusCode).toBe(200);
		await fastify.close();
	});

	it('greeting/send에서 publish 실패 시 pending 키를 삭제하고, 409 충돌 때는 삭제하지 않아요', async () => {
		const fastify = await buildApp();
		publish.mockRejectedValueOnce(new Error('redis down'));
		const failed = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/greeting/send',
			payload: { guildId: '123456789012345678', kind: 'welcome', userId: '223456789012345678' }
		});
		expect(failed.statusCode).toBe(500);
		expect(del).toHaveBeenCalledWith('sirubot:member-greeting:pending:123456789012345678');

		del.mockClear();
		set.mockResolvedValueOnce(null as unknown as string);
		const conflict = await fastify.inject({
			method: 'POST',
			url: '/v1/internal/greeting/send',
			payload: { guildId: '123456789012345678', kind: 'welcome', userId: '223456789012345678' }
		});
		expect(conflict.statusCode).toBe(409);
		expect(del).not.toHaveBeenCalled();
		expect(publish).toHaveBeenCalledTimes(1);
		await fastify.close();
	});
});
