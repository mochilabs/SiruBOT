import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayDomainError, isLyricsNotFound, searchLyricsForTrack } from './dataApiClient.ts';

describe('isLyricsNotFound', () => {
	it('treats data-api not-found answers as no results', () => {
		expect(isLyricsNotFound(new GatewayDomainError('lyrics_not_found', '가사를 찾지 못했어요.'))).toBe(true);
	});

	it('keeps real failures as errors', () => {
		expect(isLyricsNotFound(new GatewayDomainError('internal_error', 'boom'))).toBe(false);
		expect(isLyricsNotFound(new GatewayDomainError('not_found', 'route missing'))).toBe(false);
		expect(isLyricsNotFound(new GatewayDomainError('data_api_404', 'data-api 404'))).toBe(false);
		expect(isLyricsNotFound(new Error('timeout'))).toBe(false);
	});
});

describe('searchLyricsForTrack', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('asks for stored translations only when told to', async () => {
		const fetchMock = vi.fn(async (_url: string) => Response.json({ trackName: '곡' }));
		vi.stubGlobal('fetch', fetchMock);
		const track = { title: '곡', artist: '가수', durationMs: 1_000 };
		const config = { baseUrl: 'http://data-api', authKey: 'key' };
		await searchLyricsForTrack(track, config);
		await searchLyricsForTrack(track, config, { cachedTranslation: true });
		const asked = fetchMock.mock.calls.map(([url]) => new URL(url).searchParams.get('translation'));
		expect(asked).toEqual([null, 'cached']);
	});
});
