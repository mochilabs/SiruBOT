import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { deriveKeyFromSecret, encryptBytes, isEncryptedBytes } from '@sirubot/utils/secretBox';
import { registerStorageProxyRoutes } from './storage.ts';

const KEY = deriveKeyFromSecret('transcript-key')!;
const OLD = deriveKeyFromSecret('old-transcript-key')!;
const TRANSCRIPT_KEY = '100000000000000001/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.json.gz';
const GZIP = Buffer.from([0x1f, 0x8b, 8, 0, 1, 2, 3]);

async function build(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) {
	vi.stubGlobal('fetch', vi.fn(fetchImpl));
	const app = Fastify();
	registerStorageProxyRoutes(app, { storageUrl: 'http://storage', storageAuthKey: 'k', keys: { primary: KEY, candidates: [KEY, OLD] } });
	await app.ready();
	return app;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('transcript storage proxy', () => {
	it.each(['transcripts', 'ticket-transcripts'])('올릴 때 암호화해서 스토리지에 보내요 (%s)', async (prefix) => {
		let sent: Buffer | null = null;
		const app = await build(async (_url, init) => {
			sent = Buffer.from(init?.body as Uint8Array);
			return Response.json({ key: TRANSCRIPT_KEY }, { status: 201 });
		});
		const res = await app.inject({
			method: 'PUT',
			url: `/v1/storage/${prefix}/${TRANSCRIPT_KEY}`,
			headers: { 'content-type': 'application/gzip' },
			payload: GZIP
		});
		expect(res.statusCode).toBe(201);
		expect(sent).not.toBeNull();
		expect(isEncryptedBytes(sent!)).toBe(true);
		expect(sent!.includes(GZIP)).toBe(false);
		await app.close();
	});

	it('읽을 때 현재 키나 이전 키로 복호해서 gzip 원문을 돌려줘요', async () => {
		const app = await build(async () => new Response(encryptBytes(GZIP, OLD)));
		const res = await app.inject({ method: 'GET', url: `/v1/storage/transcripts/${TRANSCRIPT_KEY}` });
		expect(res.statusCode).toBe(200);
		expect(res.rawPayload).toEqual(GZIP);
		await app.close();
	});

	it('암호화 전에 저장된 평문 대화록도 그대로 읽어요', async () => {
		const app = await build(async () => new Response(GZIP));
		const res = await app.inject({ method: 'GET', url: `/v1/storage/transcripts/${TRANSCRIPT_KEY}` });
		expect(res.statusCode).toBe(200);
		expect(res.rawPayload).toEqual(GZIP);
		await app.close();
	});

	it('복호할 수 없으면 502를 돌려줘요', async () => {
		const app = await build(async () => new Response(encryptBytes(GZIP, deriveKeyFromSecret('unknown')!)));
		const res = await app.inject({ method: 'GET', url: `/v1/storage/transcripts/${TRANSCRIPT_KEY}` });
		expect(res.statusCode).toBe(502);
		await app.close();
	});
});
