import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLyricsForTrack, isLyricsProviderEnabled } from '../providers/lyricsSearch.ts';
import { LyricsNotFoundError } from '../providers/lyricsShared.ts';
import type { LyricsResult } from '../providers/types.ts';
import { sharedCache } from '../utils/cache.ts';
import { LyricsTranslator } from '../services/lyricsTranslation.ts';
import { registerCacheProviderRoutes } from './cache-providers.ts';

vi.mock('../providers/lyricsSearch.ts', () => ({ fetchLyricsForTrack: vi.fn(), isLyricsProviderEnabled: vi.fn() }));
vi.mock('../services/db.ts', () => ({ getDb: () => null }));

const lookup = vi.mocked(fetchLyricsForTrack);
const URL_BASE = '/v1/lyrics?title=Ditto&artist=NewJeans&durationMs=186000';
const DAY = 24 * 3600;

const lyrics = (over: Partial<LyricsResult> = {}): LyricsResult => ({
	trackName: 'Ditto',
	artistName: 'NewJeans',
	plainLyrics: 'a',
	syncedLyrics: '[00:01.00]a',
	provider: 'netease',
	timing: 'exact',
	complete: true,
	...over
});

describe('GET /v1/lyrics', () => {
	let app: FastifyInstance;

	beforeEach(() => {
		lookup.mockReset().mockResolvedValue(lyrics());
		vi.mocked(isLyricsProviderEnabled).mockReset().mockReturnValue(true);
		app = Fastify();
		registerCacheProviderRoutes(app, { translationProvider: { available: false } as never });
	});
	afterEach(async () => {
		vi.restoreAllMocks();
		await app.close();
		await sharedCache.disconnect();
	});

	it('returns the provider and timing but not the internal fields', async () => {
		const body = (await app.inject(URL_BASE)).json();
		expect(body).toMatchObject({ provider: 'netease', timing: 'exact', _cached: false });
		expect(body).not.toHaveProperty('complete');
	});

	it.each([
		['synced lyrics', lyrics({ complete: false }), 365 * DAY],
		['synced lyrics with a different length', lyrics({ timing: 'near' }), DAY],
		['plain lyrics', lyrics({ syncedLyrics: null }), DAY],
		['plain lyrics while a provider was down', lyrics({ syncedLyrics: null, complete: false }), 900]
	])('stores %s for the right time', async (_name, result, ttl) => {
		lookup.mockResolvedValue(result);
		const set = vi.spyOn(sharedCache, 'set');
		await app.inject(URL_BASE);
		expect(set).toHaveBeenCalledWith(expect.any(String), expect.any(String), ttl);
	});

	it.each([
		[true, 6 * 3600],
		[false, 900]
	])('remembers a miss (complete: %s) for %d seconds', async (complete, ttl) => {
		lookup.mockRejectedValue(new LyricsNotFoundError(complete));
		const set = vi.spyOn(sharedCache, 'set');
		expect((await app.inject(URL_BASE)).statusCode).toBe(404);
		expect(set).toHaveBeenCalledWith(expect.stringMatching(/:miss$/), expect.any(String), ttl);
	});

	it('looks again when the stored provider was switched off', async () => {
		await app.inject(URL_BASE);
		vi.mocked(isLyricsProviderEnabled).mockReturnValue(false);
		await app.inject(URL_BASE);
		expect(lookup).toHaveBeenCalledTimes(2);
	});

	it('refreshes a stored result once per cooldown', async () => {
		await app.inject(URL_BASE);
		await app.inject(`${URL_BASE}&refresh=1`);
		await app.inject(`${URL_BASE}&refresh=1`);
		expect(lookup).toHaveBeenCalledTimes(2);
	});

	it('starts a translation unless the caller only wants stored ones', async () => {
		const translate = vi.spyOn(LyricsTranslator.prototype, 'lookup');
		await app.inject(URL_BASE);
		await app.inject(`${URL_BASE}&translation=cached`);
		expect(translate.mock.calls.map(([, options]) => options)).toEqual([{ start: true }, { start: false }]);
		expect((await app.inject(`${URL_BASE}&translation=other`)).statusCode).toBe(400);
	});

	it('keeps answering other tracks after repeated failures', async () => {
		lookup.mockRejectedValue(new Error('every lyrics provider failed'));
		for (let i = 0; i < 6; i++) expect((await app.inject(`${URL_BASE}&source=s${i}`)).statusCode).toBe(502);
		lookup.mockResolvedValue(lyrics());
		expect((await app.inject(URL_BASE)).statusCode).toBe(200);
	});
});
