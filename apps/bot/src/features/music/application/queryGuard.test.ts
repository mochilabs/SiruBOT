import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import { AudioService } from './audioService.ts';
import { assertSafeMusicQuery, assertSafeMusicUrlTargets } from './queryGuard.ts';

describe('assertSafeMusicQuery (SSRF 차단)', () => {
	it.each([
		'http://localhost:8080/a.mp3',
		'http://127.0.0.1/secret',
		'http://127.1/secret',
		'http://169.254.169.254/latest/meta-data',
		'http://10.0.0.1/internal.mp3',
		'http://192.168.1.10/a',
		'http://172.16.0.5/a',
		'http://[::1]/a',
		'http://[::ffff:127.0.0.1]/a',
		'https://service.local/stream',
		'http://db.internal/a',
		'http://intranet/a',
		'local:/etc/passwd',
		'local:track.mp3',
		'file:///etc/passwd',
		'file:/etc/passwd',
		'ftp://example.com/a.mp3',
		'gopher://127.0.0.1:6379/',
		'http:127.0.0.1',
		'link:http://127.0.0.1/secret',
		'uri:http://169.254.169.254/latest/meta-data',
		'ytsearch:http://10.0.0.1/a',
		'apple music:http://10.0.0.1/a',
		'link:http://127.0.0.1/a\nfoo',
		'link:relative/file.mp3',
		'yt:local:/etc/passwd',
		'yt:link:etc/passwd',
		'http://example.com\\@127.0.0.1/a'
	])('위험한 URL/스킴 %s 는 차단해요', (query) => {
		expect(() => assertSafeMusicQuery(query)).toThrow(AppError);
	});

	it.each([
		'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
		'http://8.8.8.8/audio.mp3',
		'아이유 밤편지',
		'Re:Zero -Starting Life-',
		'Re:Zero',
		'1:30',
		'ytsearch:아이유 밤편지',
		'link:https://www.youtube.com/watch?v=dQw4w9WgXcQ'
	])('정상적인 공개 URL과 검색어 %s 는 허용해요', (query) => {
		expect(() => assertSafeMusicQuery(query)).not.toThrow();
	});

	it('AudioService.search 및 searchWithoutPlayer는 player.search/node.search 호출 전에 차단해요', async () => {
		const playerSearch = vi.fn();
		const nodeSearch = vi.fn();
		const service = new AudioService({
			logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
			guildService: {} as never,
			getAudio: () => ({ nodeManager: { nodes: new Map([['n1', { connected: true, search: nodeSearch }]]) } }) as never,
			getClient: () => ({}) as never,
			getMixerService: () => ({}) as never,
			lavalink: {} as never
		});

		await expect(
			service.search({ guildId: 'g1', search: playerSearch } as never, 'http://127.0.0.1/secret', 'ytsearch', { id: 'u1', username: 'u' })
		).rejects.toThrow(AppError);
		expect(playerSearch).not.toHaveBeenCalled();

		await expect(service.searchWithoutPlayer('local:/etc/passwd', 'ytsearch', { id: 'u1', username: 'u' })).rejects.toThrow(AppError);
		expect(nodeSearch).not.toHaveBeenCalled();
	});
});

describe('assertSafeMusicUrlTargets (DNS 검사)', () => {
	const resolvesTo =
		(...addresses: string[]) =>
		async () =>
			addresses.map((address) => ({ address }));

	it.each([['10.0.0.1'], ['93.184.216.34', '127.0.0.1'], ['2606:4700::1111', 'fd00::1'], ['::ffff:169.254.169.254'], ['100.64.0.1']])(
		'하나라도 내부 주소인 %j 는 막아요',
		async (...addresses) => {
			await expect(assertSafeMusicUrlTargets('https://evil.example/a.mp3', { lookupFn: resolvesTo(...addresses) })).rejects.toThrow(AppError);
		}
	);

	it('소스 접두사가 붙은 주소도 DNS를 확인해요', async () => {
		const lookupFn = vi.fn(resolvesTo('10.0.0.1'));
		await expect(assertSafeMusicUrlTargets('link:https://evil.example/a.mp3', { lookupFn })).rejects.toThrow(AppError);
		expect(lookupFn).toHaveBeenCalledWith('evil.example');
	});

	it('주소를 확인하지 못하면 거절해요', async () => {
		const lookupFn = async () => {
			throw new Error('ENOTFOUND');
		};
		await expect(assertSafeMusicUrlTargets('https://evil.example/a.mp3', { lookupFn })).rejects.toThrow(AppError);
		await expect(assertSafeMusicUrlTargets('https://evil.example/a.mp3', { lookupFn: resolvesTo() })).rejects.toThrow(AppError);
	});

	it.each(['https://[2606:4700::1111]/a.mp3', 'http://8.8.8.8/a.mp3', '아이유 밤편지'])('%s 는 DNS 조회 없이 통과해요', async (query) => {
		const lookupFn = vi.fn(resolvesTo());
		await expect(assertSafeMusicUrlTargets(query, { lookupFn })).resolves.toBeUndefined();
		expect(lookupFn).not.toHaveBeenCalled();
	});

	it('공개 주소로만 풀리면 통과해요', async () => {
		await expect(assertSafeMusicUrlTargets('https://music.example/a.mp3', { lookupFn: resolvesTo('93.184.216.34') })).resolves.toBeUndefined();
	});
});
