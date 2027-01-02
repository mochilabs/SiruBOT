import Fastify from 'fastify';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { TICKET_TRANSCRIPT_BUCKET } from '@sirubot/utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { requireAuth } from '../plugins/auth.ts';
import { ObjectStore } from '../services/objectStore.ts';
import { registerObjectRoutes } from './objects.ts';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

let dir: string;
let fastify: ReturnType<typeof Fastify>;
let store: ObjectStore;

beforeEach(async () => {
	dir = await mkdtemp(path.join(tmpdir(), 'storage-'));
	store = new ObjectStore(dir);
	fastify = Fastify();
	await registerObjectRoutes(fastify, { store, guard: requireAuth('key'), publicUrl: 'https://cdn.example.com' });
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	await fastify.close();
});

describe('GET /:bucket/*', () => {
	it('인증 없이 이미지를 주고 보안·캐시 헤더를 붙여요', async () => {
		await store.put('guild-assets', 'g1/a.png', PNG, 'image/png');
		const res = await fastify.inject({ method: 'GET', url: '/guild-assets/g1/a.png' });
		expect(res.statusCode).toBe(200);
		expect(res.headers['content-type']).toBe('image/png');
		expect(res.headers['x-content-type-options']).toBe('nosniff');
		expect(res.headers['content-disposition']).toBe('inline');
		expect(res.headers['cache-control']).toBe('public, max-age=86400');
		expect(typeof res.headers['etag']).toBe('string');
		expect(String(res.headers['etag'])).toMatch(/^"[0-9a-f]{32}"$/);
		expect(res.rawPayload.length).toBe(PNG.length);
	});

	it('If-None-Match가 ETag와 일치하면 304를 돌려줘요', async () => {
		await store.put('guild-assets', 'g1/a.png', PNG, 'image/png');
		const first = await fastify.inject({ method: 'GET', url: '/guild-assets/g1/a.png' });
		const etag = String(first.headers['etag']);

		for (const header of [etag, `W/${etag}`, `"other", ${etag}`, '*', etag.slice(1, -1)]) {
			const res = await fastify.inject({ method: 'GET', url: '/guild-assets/g1/a.png', headers: { 'if-none-match': header } });
			expect(res.statusCode).toBe(304);
			expect(res.headers['etag']).toBe(etag);
			expect(res.rawPayload.length).toBe(0);
		}

		const mismatch = await fastify.inject({ method: 'GET', url: '/guild-assets/g1/a.png', headers: { 'if-none-match': '"deadbeef"' } });
		expect(mismatch.statusCode).toBe(200);
		expect(mismatch.rawPayload.length).toBe(PNG.length);
	});

	it('폴더, 파일 아래 경로, 너무 긴 이름도 404예요', async () => {
		await store.put('guild-assets', 'g1/a.png', PNG, 'image/png');
		for (const key of ['g1', 'g1/a.png/b.png', `g1/${'a'.repeat(300)}.png`]) {
			const res = await fastify.inject({ method: 'GET', url: `/guild-assets/${key}` });
			expect(res.statusCode, key).toBe(404);
		}
		expect(await store.head('guild-assets', 'g1')).toBeNull();
	});

	it('없으면 404 JSON을 줘요', async () => {
		const res = await fastify.inject({ method: 'GET', url: '/guild-assets/g1/none.png' });
		expect(res.statusCode).toBe(404);
		expect(res.json()).toEqual({ error: '파일을 찾을 수 없어요.' });
	});

	it('경로 탈출 키는 400이에요', async () => {
		// 이중 인코딩(%252e)이어야 URL 정규화를 지나 핸들러의 키 검증까지 도달해요
		const res = await fastify.inject({ method: 'GET', url: '/guild-assets/g1/%252e%252e/%252e%252e/etc/passwd' });
		expect(res.statusCode).toBe(400);
	});

	it('비공개 transcript 버킷은 인증 없이 읽을 수 없어요', async () => {
		await store.put(TICKET_TRANSCRIPT_BUCKET, 't1/log.json.gz', Buffer.from([1]), 'application/gzip');
		const res = await fastify.inject({ method: 'GET', url: `/${TICKET_TRANSCRIPT_BUCKET}/t1/log.json.gz` });
		expect(res.statusCode).toBe(401);
		const wrong = await fastify.inject({ method: 'GET', url: `/${TICKET_TRANSCRIPT_BUCKET}/t1/log.json.gz`, headers: { authorization: 'nope' } });
		expect(wrong.statusCode).toBe(401);
	});

	it('비공개 transcript 버킷은 키가 있으면 캐시 금지로 내려줘요', async () => {
		await store.put(TICKET_TRANSCRIPT_BUCKET, 't1/log.json.gz', Buffer.from([1, 2]), 'application/gzip');
		const res = await fastify.inject({ method: 'GET', url: `/${TICKET_TRANSCRIPT_BUCKET}/t1/log.json.gz`, headers: { authorization: 'key' } });
		expect(res.statusCode).toBe(200);
		expect(res.headers['cache-control']).toBe('private, no-store');
		expect(res.headers['content-disposition']).toBe('attachment');
		expect(res.rawPayload).toEqual(Buffer.from([1, 2]));
	});
});
