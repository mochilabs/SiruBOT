import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { registerTtsRoutes } from './tts.ts';

function catalog() {
	return {
		voices: [
			{
				id: 'zunda',
				name: 'ずんだもん (ノーマル)',
				backend: 'voicevox',
				languages: ['ja'],
				kind: 'preset',
				available: false,
				credit: 'VOICEVOX:ずんだもん'
			},
			{ id: 'ko1', name: '한국어', backend: 'edge', languages: ['ko'], kind: 'preset' },
			{
				id: 'mine',
				name: 'mine',
				backend: 'clone',
				languages: ['ko'],
				kind: 'clone',
				available: true,
				owner_user_id: '111',
				visibility: 'private'
			},
			{
				id: 'pub',
				name: 'pub',
				backend: 'clone',
				languages: ['ko'],
				kind: 'clone',
				available: true,
				owner_user_id: '222',
				visibility: 'public'
			},
			{ name: 'no id' },
			null
		]
	};
}

async function buildApp(ttsUrl: string | null = 'http://tts.test') {
	const fastify = Fastify({ logger: false });
	registerTtsRoutes(fastify, { ttsUrl: ttsUrl ?? undefined });
	return fastify;
}

function mockFetch(impl: () => Promise<Response>) {
	const fn = vi.fn((_url: string) => impl());
	vi.stubGlobal('fetch', fn);
	return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('tts voices route', () => {
	it('v3 카탈로그를 파싱하고 남아 있는 복제 음성은 숨겨요', async () => {
		const fn = mockFetch(async () => Response.json(catalog()));
		const fastify = await buildApp();
		const res = await fastify.inject({ method: 'GET', url: '/v1/tts/voices?lang=KO' });
		expect(res.statusCode).toBe(200);
		const items = res.json().items as Array<Record<string, unknown>>;
		expect(items.map((i) => i.id)).toEqual(['zunda', 'ko1']);
		expect(items[0]).toEqual({
			id: 'zunda',
			name: 'ずんだもん (ノーマル)',
			backend: 'voicevox',
			languages: ['ja'],
			available: false,
			credit: 'VOICEVOX:ずんだもん'
		});
		expect(items[1]?.available).toBe(true);
		expect(fn.mock.calls[0]?.[0]).toBe('http://tts.test/v1/voices?lang=ko');
		await fastify.close();
	});

	it('user_id가 있으면 라우터에 넘기고, 개인 목소리가 섞인 목록은 캐시하지 않아요', async () => {
		const lab = { id: 'lab:01', name: '새벽 라디오', backend: 'voxcpm2', languages: ['ko'], kind: 'lab', owner_user_id: '123456789012345678' };
		const fn = mockFetch(async () => Response.json({ voices: [lab] }));
		const fastify = await buildApp();
		const url = '/v1/tts/voices?user_id=123456789012345678';
		expect((await fastify.inject({ method: 'GET', url })).json().items[0].id).toBe('lab:01');
		await fastify.inject({ method: 'GET', url });
		expect(fn).toHaveBeenCalledTimes(2);
		expect(fn.mock.calls[0]?.[0]).toBe('http://tts.test/v1/voices?user_id=123456789012345678');
		await fastify.close();
	});

	it('업스트림이 실패하면 502예요', async () => {
		mockFetch(async () => new Response('x', { status: 500 }));
		const fastify = await buildApp();
		const res = await fastify.inject({ method: 'GET', url: '/v1/tts/voices' });
		expect(res.statusCode).toBe(502);
		await fastify.close();
	});

	it('연결에 실패해도 502예요', async () => {
		mockFetch(async () => {
			throw new Error('down');
		});
		const fastify = await buildApp();
		const res = await fastify.inject({ method: 'GET', url: '/v1/tts/voices' });
		expect(res.statusCode).toBe(502);
		await fastify.close();
	});

	it('SIRU_TTS_URL이 없으면 503이에요', async () => {
		const fastify = await buildApp(null);
		const res = await fastify.inject({ method: 'GET', url: '/v1/tts/voices' });
		expect(res.statusCode).toBe(503);
		await fastify.close();
	});
});
