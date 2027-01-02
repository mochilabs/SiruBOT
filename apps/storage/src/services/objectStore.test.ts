import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ObjectStore } from './objectStore.ts';

let dir: string;
let store: ObjectStore;

beforeEach(async () => {
	dir = await mkdtemp(path.join(tmpdir(), 'storage-'));
	store = new ObjectStore(dir);
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe('ObjectStore', () => {
	it('저장·조회·삭제가 동작해요', async () => {
		await store.put('guild-assets', 'g1/a.png', new Uint8Array([1, 2, 3]), 'image/png');
		const got = await store.get('guild-assets', 'g1/a.png');
		expect(got).not.toBeNull();
		expect(got!.bytes.length).toBe(3);
		expect(got!.contentType).toBe('image/png');
		await store.delete('guild-assets', 'g1/a.png');
		expect(await store.get('guild-assets', 'g1/a.png')).toBeNull();
	});

	it('경로 탈출 키는 거부해요', async () => {
		await expect(store.put('guild-assets', '../escape.png', new Uint8Array([1]), 'image/png')).rejects.toThrow();
		await expect(store.get('guild-assets', 'a/../../etc/passwd')).rejects.toThrow();
		await expect(store.put('guild-assets', 'g1/a..b.png', new Uint8Array([1]), 'image/png')).rejects.toThrow();
		await expect(store.put('guild-assets', '', new Uint8Array([1]), 'image/png')).rejects.toThrow();
	});

	it('prefix로 목록을 뽑아요', async () => {
		await store.put('guild-assets', 'g1/a.png', new Uint8Array([1]), 'image/png');
		await store.put('guild-assets', 'g1/b.png', new Uint8Array([2]), 'image/png');
		await store.put('guild-assets', 'g2/c.png', new Uint8Array([3]), 'image/png');
		const listed = (await store.list('guild-assets', 'g1/', 100)).items;
		expect(listed.map((o) => o.key).sort()).toEqual(['g1/a.png', 'g1/b.png']);
		expect(listed.every((o) => o.contentType === 'image/png')).toBe(true);
		expect(listed.every((o) => typeof o.lastModified === 'string' && o.lastModified.length > 0)).toBe(true);
	});

	it('원자적 put은 임시 파일을 남기지 않고 list는 숨김 임시 파일을 제외해요', async () => {
		await store.put('guild-assets', 'g1/a.png', new Uint8Array([1, 2]), 'image/png');
		await store.put('guild-assets', 'g1/a.png', new Uint8Array([3, 4, 5]), 'image/png');
		const got = await store.get('guild-assets', 'g1/a.png');
		expect(Buffer.from(got!.bytes)).toEqual(Buffer.from([3, 4, 5]));
		const files = await readdir(path.join(dir, 'guild-assets', 'g1'));
		expect(files).toEqual(['a.png']);

		await writeFile(path.join(dir, 'guild-assets', 'g1', '.tmp-in-flight'), new Uint8Array([9]));
		const listed = await store.list('guild-assets', 'g1/', 100);
		expect(listed.items.map((o) => o.key)).toEqual(['g1/a.png']);
	});

	it('maxKeys로 자르기 전에 키를 결정적으로 정렬해요', async () => {
		for (const name of ['z.png', 'm.png', 'a.png', 'b.png', 'c.png']) {
			await store.put('guild-assets', `g1/${name}`, new Uint8Array([1]), 'image/png');
		}
		const listed = await store.list('guild-assets', 'g1/', 3);
		expect(listed.truncated).toBe(true);
		expect(listed.items.map((o) => o.key)).toEqual(['g1/a.png', 'g1/b.png', 'g1/c.png']);
	});

	it('없는 객체 삭제는 false를 돌려줘요 (ENOENT 멱등성)', async () => {
		expect(await store.delete('guild-assets', 'g1/missing.png')).toBe(false);
		await store.put('guild-assets', 'g1/once.png', new Uint8Array([1]), 'image/png');
		expect(await store.delete('guild-assets', 'g1/once.png')).toBe(true);
		expect(await store.delete('guild-assets', 'g1/once.png')).toBe(false);
	});
});
