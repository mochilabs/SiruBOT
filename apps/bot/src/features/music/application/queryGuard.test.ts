import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import { AudioService } from './audioService.ts';
import { assertSafeMusicQuery } from './queryGuard.ts';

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
		'http:127.0.0.1'
	])('위험한 URL/스킴 %s 는 차단해요', (query) => {
		expect(() => assertSafeMusicQuery(query)).toThrow(AppError);
	});

	it.each([
		'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
		'http://8.8.8.8/audio.mp3',
		'아이유 밤편지',
		'Re:Zero -Starting Life-',
		'Re:Zero',
		'1:30'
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
