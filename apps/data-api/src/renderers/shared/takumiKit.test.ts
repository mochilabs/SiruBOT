import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchImageDataUri } from './takumiKit.tsx';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

describe('fetchImageDataUri', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('safeFetch(ssrfDispatcher)로 이미지를 가져와 매직 바이트 기준 MIME으로 data URI를 생성해요', async () => {
		const fetchMock = vi.fn(async () => new Response(PNG_BYTES, { status: 200, headers: { 'content-type': 'image/webp' } }));
		vi.stubGlobal('fetch', fetchMock);

		const uri = await fetchImageDataUri('https://cdn.discordapp.com/avatars/1/abc.png');

		expect(uri).toBe(`data:image/png;base64,${Buffer.from(PNG_BYTES).toString('base64')}`);
		const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit & { dispatcher?: unknown }])[1];
		expect(init.dispatcher).toBeDefined();
	});

	it('Content-Type이 image/*여도 실제 매직 바이트가 이미지가 아니면 거부해요', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('<html>not an image</html>', { status: 200, headers: { 'content-type': 'image/png' } }))
		);

		await expect(fetchImageDataUri('https://cdn.discordapp.com/avatars/1/fake.png')).resolves.toBeNull();
	});

	it('Content-Length가 2MB를 넘으면 본문을 읽지 않고 거부해요', async () => {
		const cancel = vi.fn(async () => undefined);
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					({
						ok: true,
						headers: new Headers({ 'content-type': 'image/png', 'content-length': String(3 * 1024 * 1024) }),
						body: { cancel }
					}) as unknown as Response
			)
		);

		await expect(fetchImageDataUri('https://cdn.discordapp.com/avatars/1/big.png')).resolves.toBeNull();
		expect(cancel).toHaveBeenCalledTimes(1);
	});

	it('스트림 전송 중 누적 바이트가 2MB를 넘으면 즉시 스트림을 취소하고 거부해요', async () => {
		const cancel = vi.fn(async () => undefined);
		let reads = 0;
		const chunk = new Uint8Array(1024 * 1024);
		chunk.set(PNG_BYTES, 0);
		const reader = {
			read: vi.fn(async () => {
				reads++;
				if (reads <= 3) return { done: false, value: chunk };
				return { done: true, value: undefined };
			}),
			cancel
		};
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () =>
					({
						ok: true,
						headers: new Headers({ 'content-type': 'image/png' }),
						body: { getReader: () => reader }
					}) as unknown as Response
			)
		);

		await expect(fetchImageDataUri('https://cdn.discordapp.com/avatars/1/stream-big.png')).resolves.toBeNull();
		expect(cancel).toHaveBeenCalledTimes(1);
		expect(reads).toBe(3);
	});
});
