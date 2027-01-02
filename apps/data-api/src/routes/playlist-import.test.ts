import { beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { PendingRequestPool } from '@sirubot/utils';
import type { PlaylistImportHubResult } from '../services/playlistImportHub.ts';

const { requestPlaylistImport } = vi.hoisted(() => ({ requestPlaylistImport: vi.fn() }));
vi.mock('../services/playlistImportHub.ts', async (original) => ({ ...(await original<object>()), requestPlaylistImport }));

import { hub } from '../services/playlistImportHub.ts';
import { registerPlaylistImportRoutes } from './playlist-import.ts';

const RESULT = { playlistId: 'p1', playlistName: '목록', created: true, added: 2, duplicates: 0, missing: 1, overLimit: 0 };
const BODY = { userId: '123456789012345678', link: 'https://www.youtube.com/playlist?list=PL1234567890' };

async function post(payload: object) {
	const fastify = Fastify({ logger: false });
	registerPlaylistImportRoutes(fastify);
	const response = await fastify.inject({ method: 'POST', url: '/v1/internal/playlists/import', payload });
	await fastify.close();
	return response;
}

describe('playlist import route', () => {
	beforeEach(() => {
		requestPlaylistImport.mockReset();
	});

	it('봇에 요청을 넘기고 결과를 그대로 돌려줘요', async () => {
		requestPlaylistImport.mockResolvedValue({ ok: true, result: RESULT });
		const response = await post(BODY);
		expect(response.statusCode).toBe(200);
		expect(response.json()).toEqual({ ok: true, result: RESULT });
		expect(requestPlaylistImport).toHaveBeenCalledWith({ ...BODY, requestId: expect.any(String) });
	});

	it.each([{}, { ...BODY, userId: 'abc' }, { ...BODY, link: 'x'.repeat(501) }, { ...BODY, playlistId: 'not-a-uuid' }])(
		'잘못된 본문은 봇에 보내지 않고 400을 줘요',
		async (payload) => {
			expect((await post(payload)).statusCode).toBe(400);
			expect(requestPlaylistImport).not.toHaveBeenCalled();
		}
	);

	it('실패 이유에 맞는 상태와 문구를 줘요', async () => {
		requestPlaylistImport.mockResolvedValueOnce({ ok: false, reason: 'bot_error', message: '못 찾았어요.', code: 'playlist_empty' });
		const rejected = await post(BODY);
		expect([rejected.statusCode, rejected.json()]).toEqual([400, { error: 'playlist_empty', message: '못 찾았어요.' }]);

		requestPlaylistImport.mockResolvedValueOnce({ ok: false, reason: 'timeout', message: null });
		const timeout = await post(BODY);
		expect(timeout.statusCode).toBe(502);
		expect(timeout.json()).toMatchObject({ error: 'bot_timeout', message: expect.stringContaining('먼저 확인해 주세요') });

		requestPlaylistImport.mockResolvedValueOnce({ ok: false, reason: 'redis_unavailable', message: null });
		expect((await post(BODY)).statusCode).toBe(503);
	});
});

describe('playlist import hub', () => {
	const requestId = 'c9d3a1b2-4e5f-4a6b-8c7d-2b1e3f4a5c61';
	const answer = async (body: object) => {
		const pending = new PendingRequestPool<PlaylistImportHubResult>({
			capacity: 1,
			timeoutResult: () => ({ ok: false, reason: 'timeout', message: null })
		});
		const promise = pending.register(requestId, 1_000);
		expect(hub.correlate(JSON.stringify({ requestId, ...body }), pending, new Map([[requestId, { userId: BODY.userId }]]))).toBe('resolved');
		return promise;
	};

	it('봇의 응답을 결과나 거절로 바꿔요', async () => {
		await expect(answer({ result: RESULT })).resolves.toEqual({ ok: true, result: RESULT });
		await expect(answer({ error: '바빠요.', code: 'import_busy' })).resolves.toEqual({
			ok: false,
			reason: 'bot_error',
			message: '바빠요.',
			code: 'import_busy'
		});
	});
});
