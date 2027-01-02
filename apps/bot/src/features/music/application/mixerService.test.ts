import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTesting } from '../../../lib/config.ts';
import { makeTestConfig } from '../../../lib/config.testing.ts';
import type { Player, Track, TrackEndEvent } from 'lavalink-client';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { RelatedTrackHistory } from '../lavalink/player/relatedTrackHistory.ts';
import { commitLocal, handleMixerAdvanced, handleMixerOverridden, handleMixerTrackEnd } from '../lavalink/handlers/mixerHandlers.ts';
import { getTargetNextTrack } from '../lavalink/queue/queueWrapper.ts';
import { MixerService } from './mixerService.ts';

const getMixerSettingsMock = vi.fn().mockResolvedValue({ silenceSkip: true, crossfadeEnabled: true, crossfadeMs: 3000, normalizationEnabled: false });
const container: Record<string, any> = {
	logger: { warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
	playerNotifier: { updateController: vi.fn() },
	sponsorBlockService: { prefetch: vi.fn(), queueChanged: vi.fn() }
};

const makeMixerService = () =>
	new MixerService({
		logger: container.logger as never,
		getMixerSettings: getMixerSettingsMock,
		callTimeoutMs: makeTestConfig().mixer.callTimeoutMs,
		getPlayerNotifier: () => container.playerNotifier,
		lavalink: container as never
	});

function fakePlayer(): Player {
	return {
		relatedTrackHistory: new RelatedTrackHistory(),
		guildId: '123456789012345678',
		node: { options: { host: 'localhost', port: 2333, authorization: 'node-pw' } }
	} as unknown as Player;
}

beforeEach(() => setConfigForTesting(makeTestConfig()));
afterEach(() => setConfigForTesting(null));

describe('MixerService v2 Protocol Tests', () => {
	let fetchMock: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		fetchMock = vi.fn();
		globalThis.fetch = fetchMock as unknown as typeof fetch;
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('can be constructed before the player notifier exists and reads it when skip stops playback', async () => {
		let notifier: { updateController: ReturnType<typeof vi.fn> } | undefined;
		const service = new MixerService({
			logger: container.logger as never,
			getMixerSettings: getMixerSettingsMock,
			callTimeoutMs: makeTestConfig().mixer.callTimeoutMs,
			getPlayerNotifier: () => notifier as never,
			lavalink: container as never
		});
		notifier = { updateController: vi.fn() };
		const player = { ...fakePlayer(), queue: { current: { encoded: 'a' }, tracks: [] } } as unknown as CustomPlayer;
		await service.skip(player);
		expect(notifier.updateController).toHaveBeenCalledWith(player);
	});

	describe('skip to a queued track', () => {
		const queued = (id: string) =>
			({ encoded: id, info: { identifier: id }, requester: { id: 'u1' }, userData: { uid: `uid-${id}` } }) as unknown as Track;
		const queuePlayer = (...tracks: Track[]) =>
			({ ...fakePlayer(), queue: { current: queued('now'), tracks, previous: [] } }) as unknown as CustomPlayer;

		it.each([
			['a position past the end', 4, undefined, 'not_found'],
			['a uid that already left the queue', 1, 'uid-gone', 'conflict']
		])('rejects %s and leaves the queue untouched', async (_label, position, uid, kind) => {
			const player = queuePlayer(queued('a'), queued('b'));
			await expect(makeMixerService().skip(player, position, uid)).rejects.toMatchObject({ kind });
			expect(player.queue.tracks.map((track) => track.encoded)).toEqual(['a', 'b']);
			expect(player.queue.current?.encoded).toBe('now');
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it('follows the uid when the position is stale', async () => {
			fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
			const player = queuePlayer(queued('b'), queued('c'), queued('d'));
			await makeMixerService().skip(player, 3, 'uid-c');
			expect(player.queue.current?.encoded).toBe('c');
		});

		it('영상을 아직 안 찾은 곡으로 건너뛰면 먼저 찾고, 없으면 그다음 곡을 틀어요', async () => {
			fetchMock.mockImplementation(async () => new Response('{}', { status: 200 }));
			const pending = (id: string) => ({ info: { title: id }, userData: { uid: `uid-${id}`, pending: 'chart' } }) as unknown as Track;
			const player = queuePlayer(queued('a'), pending('gone'), pending('found'), queued('d'));
			const service = makeMixerService();
			(service as unknown as { deps: { lavalink: object } }).deps.lavalink = {
				...(service as unknown as { deps: { lavalink: object } }).deps.lavalink,
				chartTracks: {
					prepareNext: async () => {
						player.queue.tracks.shift();
						Object.assign(player.queue.tracks[0]!, { encoded: 'found' });
					}
				}
			};
			await service.skip(player, 2, 'uid-gone');
			expect(player.queue.current?.encoded).toBe('found');
			expect(player.queue.tracks.map((track) => track.encoded)).toEqual(['d']);
		});
	});

	it('retries busy analysis and clears a removed target', async () => {
		const service = makeMixerService();
		const player = fakePlayer() as CustomPlayer;
		const track = { encoded: 'next', info: { isSeekable: true, isStream: false } } as Track;
		getMixerSettingsMock.mockResolvedValue({ automixEnabled: true } as any);
		fetchMock.mockImplementation(
			async (url: string) =>
				new Response(JSON.stringify(url.includes('/state') ? { adaptiveTransitionsSupported: true } : { accepted: false }), { status: 202 })
		);
		await service.prepareNextAnalysis(player, track);
		await service.prepareNextAnalysis(player, track);
		expect(fetchMock).toHaveBeenCalledTimes(4);
		fetchMock.mockImplementation(
			async (url: string) =>
				new Response(JSON.stringify(url.includes('/state') ? { adaptiveTransitionsSupported: true } : { accepted: true }), { status: 202 })
		);
		await service.prepareNextAnalysis(player, track);
		await service.prepareNextAnalysis(player, null);
		await service.prepareNextAnalysis(player, track);
		expect(fetchMock).toHaveBeenCalledTimes(8);
		getMixerSettingsMock.mockResolvedValue({ automixEnabled: false } as any);
	});

	it('does not POST to a different node after an awaited capability response', async () => {
		const service = makeMixerService();
		const player = fakePlayer() as CustomPlayer;
		const track = { encoded: 'next', info: { isSeekable: true, isStream: false } } as Track;
		getMixerSettingsMock.mockResolvedValueOnce({ automixEnabled: true } as any);
		const response = new Response(JSON.stringify({ adaptiveTransitionsSupported: true }));
		const result = Promise.withResolvers<typeof response>();
		fetchMock.mockReturnValueOnce(result.promise);
		const analysis = service.prepareNextAnalysis(player, track);
		await Promise.resolve();
		Object.assign(player, { node: { options: { host: 'new', port: 2333 } } });
		result.resolve(response);
		await analysis;
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('sends preservation only when explicitly supplied to arm', async () => {
		fetchMock.mockImplementation(async () => new Response('{}'));
		const service = makeMixerService();
		const player = fakePlayer() as CustomPlayer;
		await service.arm(player, { epoch: 1, encodedTrack: 'next' });
		expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('preserveTransition');
		await service.arm(player, { epoch: 2, encodedTrack: 'next', preserveTransition: true });
		expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toHaveProperty('preserveTransition', true);
	});

	it('serializes incoming and outgoing SponsorBlock boundary positions', async () => {
		fetchMock.mockResolvedValue(new Response('{}'));
		const service = makeMixerService();
		await service.arm(fakePlayer() as CustomPlayer, {
			epoch: 3,
			encodedTrack: 'next',
			startPositionMs: 12000,
			outgoingEndPositionMs: 54000
		});
		expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
			startPositionMs: 12000,
			outgoingEndPositionMs: 54000
		});
	});

	it('warms analysis once per target only with 자동 믹스 and server support', async () => {
		const service = makeMixerService();
		const player = fakePlayer() as CustomPlayer;
		const track = { encoded: 'next', info: { isSeekable: true, isStream: false } } as Track;
		getMixerSettingsMock.mockResolvedValueOnce({ automixEnabled: true } as any);
		fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ adaptiveTransitionsSupported: true })));
		fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ accepted: true }), { status: 202 }));
		await Promise.all([service.prepareNextAnalysis(player, track), service.prepareNextAnalysis(player, track)]);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[1][0]).toContain('/mixer/analyze');
		expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ guildId: player.guildId, encodedTrack: 'next' });
		await service.prepareNextAnalysis(player, track);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('skips early analysis for disabled settings, streams, unsupported servers and errors', async () => {
		const player = fakePlayer() as CustomPlayer;
		const track = { encoded: 'next', info: { isSeekable: true, isStream: false } } as Track;
		await makeMixerService().prepareNextAnalysis(player, track);
		expect(fetchMock).not.toHaveBeenCalled();
		getMixerSettingsMock.mockResolvedValueOnce({ automixEnabled: true } as any);
		fetchMock.mockResolvedValueOnce(new Response('{}'));
		await makeMixerService().prepareNextAnalysis(player, track);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		getMixerSettingsMock.mockResolvedValueOnce({ automixEnabled: true } as any);
		fetchMock.mockRejectedValueOnce(new Error('offline'));
		await expect(makeMixerService().prepareNextAnalysis(player, track)).resolves.toBeUndefined();
		await makeMixerService().prepareNextAnalysis(player, { ...track, info: { ...track.info, isStream: true } });
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('returns the 202 enqueue receipt for announce', async () => {
		fetchMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ guildId: '123', id: 42, position: 1, queueLength: 1 }), {
				status: 202,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const service = makeMixerService();
		const result = await service.announce(fakePlayer(), 'https://tts.example/clip.mp3', 0.2);
		expect(result).toEqual({ guildId: '123', id: 42, position: 1, queueLength: 1 });
	});

	it('announce sends the gain only when it is given', async () => {
		fetchMock.mockImplementation(async () => new Response('{}', { status: 202 }));

		const service = makeMixerService();
		await service.announce(fakePlayer(), 'clip', 0.2, 'parallel', 'left', 1.5);
		await service.announce(fakePlayer(), 'clip', 0.2);

		const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
		expect(bodies[0]).toMatchObject({ identifier: 'clip', duckLevel: 0.2, mode: 'parallel', channel: 'left', gain: 1.5 });
		expect(bodies[1]).not.toHaveProperty('gain');
	});

	it('throws MixerRequestError on non-2xx', async () => {
		fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'bad input' }), { status: 400 }));

		const service = makeMixerService();
		await expect(service.announce(fakePlayer(), 'clip', 0.2)).rejects.toMatchObject({
			name: 'MixerRequestError',
			status: 400
		});
	});

	it('arm sends Idempotency-Key header and correct body', async () => {
		fetchMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ state: 'ARMED', epoch: 42 }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const service = makeMixerService();
		const player = fakePlayer() as CustomPlayer;
		await service.arm(player, { epoch: 42, encodedTrack: 'enc-abc' }, 'test-key-123');

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://localhost:2333/mixer/queue/arm');
		expect(init.method).toBe('POST');
		expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('test-key-123');
		expect(JSON.parse(init.body as string)).toEqual({
			guildId: '123456789012345678',
			epoch: 42,
			encodedTrack: 'enc-abc',
			isEmpty: false
		});
	});

	it('override sends action and Idempotency-Key header', async () => {
		fetchMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ state: 'PLAYING', epoch: 43 }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const service = makeMixerService();
		const player = fakePlayer() as CustomPlayer;
		await service.override(player, { epoch: 43, action: 'PLAY_NOW', encodedTrack: 'enc-xyz' }, 'test-key-456');

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://localhost:2333/mixer/queue/override');
		expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('test-key-456');
		expect(JSON.parse(init.body as string)).toEqual({
			guildId: '123456789012345678',
			epoch: 43,
			action: 'PLAY_NOW',
			encodedTrack: 'enc-xyz'
		});
	});

	it('reset forces lastKnownEpoch update', async () => {
		fetchMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ lastKnownEpoch: 100, protocolVersion: 2 }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const service = makeMixerService();
		const player = fakePlayer() as CustomPlayer;
		await service.reset(player, 100, 'test-reset-key');

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://localhost:2333/mixer/reset');
		expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('test-reset-key');
		expect(JSON.parse(init.body as string)).toEqual({
			guildId: '123456789012345678',
			epoch: 100
		});
	});

	it('preloadUpcoming and clearNext notify queue mutation when head track changes', async () => {
		vi.useFakeTimers();
		fetchMock.mockResolvedValue(
			new Response(JSON.stringify({ state: 'PLAYING', epoch: 2 }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const service = makeMixerService();
		container.mixerService = service as any;
		const player = {
			...fakePlayer(),
			repeatMode: 'off',
			currentEpoch: 1,
			mixerRuntime: {
				pending: new Map(),
				transitionSeq: 0,
				lastTargetUid: 'uid-old',
				invalidateTimer: null
			},
			queue: {
				current: { encoded: 'cur', userData: { uid: 'uid-cur' } },
				tracks: [{ encoded: 'next-new', info: { isSeekable: true, isStream: false }, userData: { uid: 'uid-new' } }],
				previous: []
			}
		} as unknown as CustomPlayer;

		await service.preloadUpcoming(player);
		expect(player.currentEpoch).toBe(2);
		await vi.advanceTimersByTimeAsync(60);
		expect(fetchMock).toHaveBeenCalledWith('http://localhost:2333/mixer/queue/invalidate', expect.objectContaining({ method: 'POST' }));
		vi.useRealTimers();
	});

	it('handleMixerNeedNext ignores solo TTS current track and retries 409 on the next arm', async () => {
		const { handleMixerNeedNext } = await import('../lavalink/handlers/mixerHandlers.ts');
		const { TTS_CLIP_REQUESTER_ID } = await import('../lavalink/requester.ts');
		const { container } = await import('@sapphire/framework');
		const service = makeMixerService();
		container.mixerService = service as any;

		const ttsPlayer = {
			...fakePlayer(),
			repeatMode: 'off',
			currentEpoch: 5,
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: null, invalidateTimer: null },
			queue: {
				current: { encoded: 'tts-enc', requester: { id: TTS_CLIP_REQUESTER_ID } },
				tracks: [{ encoded: 'song-a', info: { identifier: 'a' } }],
				previous: []
			}
		} as unknown as CustomPlayer;

		await handleMixerNeedNext(container as never, ttsPlayer, { remainingMs: 2000, currentTrackEncoded: 'tts-enc' });
		expect(fetchMock).not.toHaveBeenCalled();

		fetchMock
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ error: 'STALE_EPOCH', lastKnownEpoch: 12 }), {
					status: 409,
					headers: { 'Content-Type': 'application/json' }
				})
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ state: 'NO_NEXT', epoch: 12 }), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				})
			);

		const musicPlayer = {
			...fakePlayer(),
			repeatMode: 'off',
			playing: true,
			currentEpoch: 5,
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: null, invalidateTimer: null },
			queue: {
				current: { encoded: 'song-cur', requester: { id: 'user-1' } },
				tracks: [],
				previous: []
			}
		} as unknown as CustomPlayer;

		await handleMixerNeedNext(container as never, musicPlayer, { remainingMs: 5000, currentTrackEncoded: 'song-cur' });
		expect(musicPlayer.currentEpoch).toBe(12);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		const retryBody = JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string);
		expect(retryBody).toEqual({
			guildId: '123456789012345678',
			epoch: 12,
			encodedTrack: null,
			isEmpty: true
		});
	});

	it('repeatMode=queue returns current track when tracks is empty and rotates queue on commitLocal (B-1)', () => {
		const trackA = { encoded: 'enc-a', info: { identifier: 'id-a' }, userData: { uid: 'uid-a' } } as unknown as Track;
		const trackB = { encoded: 'enc-b', info: { identifier: 'id-b' }, userData: { uid: 'uid-b' } } as unknown as Track;
		const saveMock = vi.fn().mockResolvedValue(undefined);

		const player = {
			...fakePlayer(),
			repeatMode: 'queue',
			currentEpoch: 1,
			transitionState: { confirmedNowPlaying: trackA },
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: 'uid-b', invalidateTimer: null },
			queue: {
				current: trackA,
				tracks: [trackB],
				previous: [],
				utils: { save: saveMock }
			}
		} as unknown as CustomPlayer;

		commitLocal(container as never, player, trackB, { invalidate: false, bumpEpoch: false });
		expect(player.queue.current).toBe(trackB);
		expect(player.relatedTrackHistory.has(trackB)).toBe(true);
		expect(player.queue.tracks).toEqual([trackA]);
		expect(player.currentEpoch).toBe(1);
		expect(saveMock).toHaveBeenCalled();

		player.queue.tracks.splice(0, player.queue.tracks.length);
		expect(getTargetNextTrack(player)).toBe(trackB);
	});

	it('handleMixerAdvanced normal commit does not bump currentEpoch or fire invalidate (B-2 / C-01)', async () => {
		const trackA = { encoded: 'enc-a', info: { identifier: 'id-a' }, userData: { uid: 'uid-a' } } as unknown as Track;
		const trackB = { encoded: 'enc-b', info: { identifier: 'id-b' }, userData: { uid: 'uid-b' } } as unknown as Track;
		const trackC = { encoded: 'enc-c', info: { identifier: 'id-c' }, userData: { uid: 'uid-c' } } as unknown as Track;

		const player = {
			...fakePlayer(),
			repeatMode: 'off',
			currentEpoch: 5,
			transitionState: { confirmedNowPlaying: trackA },
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: 'uid-b', invalidateTimer: null },
			queue: {
				current: trackA,
				tracks: [trackB, trackC],
				previous: [],
				utils: { save: vi.fn().mockResolvedValue(undefined) }
			}
		} as unknown as CustomPlayer;

		await handleMixerAdvanced(container as never, player, { epoch: 5, encodedTrack: 'enc-b', handoffType: 'CROSSFADE', handoffId: 'h-1' });
		expect(player.queue.current).toBe(trackB);
		expect(player.relatedTrackHistory.has(trackB)).toBe(true);
		expect(player.queue.tracks).toEqual([trackC]);
		expect(player.currentEpoch).toBe(5);
		expect(player.mixerRuntime.lastTargetUid).toBe('uid-c');
		expect(player.mixerRuntime.invalidateTimer).toBeNull();
	});

	it('handleMixerTrackEnd coldStart plays pre-shifted current track when lavalink-client queueTrackEnd already shifted queue (C-03)', async () => {
		vi.useFakeTimers();
		const service = makeMixerService();
		container.mixerService = service;

		fetchMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ state: 'PLAYING', epoch: 3 }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const trackA = { encoded: 'enc-a', info: { identifier: 'id-a' }, userData: { uid: 'uid-a' } } as unknown as Track;
		const trackB = { encoded: 'enc-b', info: { identifier: 'id-b' }, userData: { uid: 'uid-b' } } as unknown as Track;
		const trackC = { encoded: 'enc-c', info: { identifier: 'id-c' }, userData: { uid: 'uid-c' } } as unknown as Track;

		const player = {
			...fakePlayer(),
			node: {
				options: { host: 'localhost', port: 2333, authorization: 'node-pw' },
				fetchPlayer: vi.fn().mockResolvedValue({ track: null })
			},
			repeatMode: 'off',
			currentEpoch: 3,
			transitionState: { confirmedNowPlaying: trackA, lastStartedEncoded: 'enc-a' },
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: 'uid-b', invalidateTimer: null },
			queue: {
				current: trackB,
				tracks: [trackC],
				previous: [trackA],
				utils: { save: vi.fn().mockResolvedValue(undefined) }
			}
		} as unknown as CustomPlayer;

		const endEvent = { reason: 'finished', track: { encoded: 'enc-a' } } as unknown as TrackEndEvent;
		const endPromise = handleMixerTrackEnd(container as never, player, endEvent);
		await vi.advanceTimersByTimeAsync(250);
		await endPromise;

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://localhost:2333/mixer/queue/override');
		expect(JSON.parse(init.body as string)).toEqual({
			guildId: '123456789012345678',
			epoch: 3,
			action: 'PLAY_NOW',
			encodedTrack: 'enc-b'
		});
		expect(player.queue.current).toBe(trackB);
		expect(player.queue.tracks).toEqual([trackC]);

		const reqId = (init.headers as Record<string, string>)['Idempotency-Key'];
		handleMixerOverridden(container as never, player, { epoch: 3, requestId: reqId, action: 'PLAY_NOW' });
		vi.useRealTimers();
	});
	it('invalidate retries on 409 STALE_EPOCH and observeMixerEvent tracks overlap state (B-11, B-13)', async () => {
		fetchMock
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ error: 'STALE_EPOCH', lastKnownEpoch: 15 }), {
					status: 409,
					headers: { 'Content-Type': 'application/json' }
				})
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ state: 'PLAYING', epoch: 15, refiredNeedNext: true }), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				})
			);

		const service = makeMixerService();
		const player = {
			...fakePlayer(),
			currentEpoch: 4
		} as unknown as CustomPlayer;

		service.observeMixerEvent({
			op: 'mixer',
			type: 'overlapStart',
			guildId: '123456789012345678',
			track: { identifier: 'rel-1' }
		});
		expect(service.isOverlapActive('123456789012345678')).toBe(true);
		expect(service.getOverlapTrackIdentifier('123456789012345678')).toBe('rel-1');

		await service.invalidate(player, 4);
		expect(player.currentEpoch).toBe(15);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(service.isOverlapActive('123456789012345678')).toBe(false);
	});

	it('곡이 끝났는데 다음 곡의 영상이 아직 없으면 찾은 뒤에 틀어요', async () => {
		vi.useFakeTimers();
		container.mixerService = makeMixerService();
		fetchMock.mockImplementation(async () => new Response('{}', { status: 200 }));
		const ended = { encoded: 'ended', info: { identifier: 'ended' }, userData: { uid: 'uid-ended' } } as unknown as Track;
		const next = { info: { title: '노래' }, userData: { uid: 'uid-next', pending: 'chart' } } as unknown as Track;
		const player = {
			...fakePlayer(),
			currentEpoch: 3,
			repeatMode: 'off',
			node: { ...fakePlayer().node, fetchPlayer: vi.fn().mockResolvedValue({ track: null }) },
			transitionState: { confirmedNowPlaying: ended, lastStartedEncoded: 'ended' },
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: null, invalidateTimer: null },
			queue: { current: ended, previous: [], tracks: [next], utils: { save: vi.fn().mockResolvedValue(undefined) } }
		} as unknown as CustomPlayer;
		const prepareNext = vi.fn(async () => void Object.assign(next, { encoded: 'found' }));

		const end = handleMixerTrackEnd({ ...container, chartTracks: { prepareNext } } as never, player, {
			reason: 'finished',
			track: ended
		} as unknown as TrackEndEvent);
		await vi.advanceTimersByTimeAsync(250);
		await end;

		expect(prepareNext).toHaveBeenCalledWith(player, { now: true });
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({ action: 'PLAY_NOW', encodedTrack: 'found' });
		expect(player.queue.current).toBe(next);
		vi.clearAllTimers();
		vi.useRealTimers();
	});

	it('handleMixerTrackEnd coldStart matches ended track even when Lavaplayer TrackEndEvent encodes non-zero end position', async () => {
		vi.useFakeTimers();
		const service = makeMixerService();
		container.mixerService = service;
		fetchMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ state: 'PLAYING', epoch: 3, duplicate: false }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);

		const posZeroA =
			'QAAA4QMANe2YgeuqheuPhOykkSDpnanlkb3pgZPkuK0gKEFpTkEgVEhFIEVORCkgLyBtaWxsIGNvdmVyAARtaWxsAAAAAAADAYgAC09XbktPWWJHMjNBAAEAK2h0dHBzOi8vd3d3LnlvdXR1YmUuY29tL3dhdGNoP3Y9T1duS09ZYkcyM0EBAD9odHRwczovL2kueXRpbWcuY29tL3ZpL09XbktPWWJHMjNBL21heHJlc2RlZmF1bHQuanBnP3Y9NjkxMTcwYjYAABJ5b3V0dWJlLWZpbGUtY2FjaGUAAAAAAAAAAA==';
		const bufA = Buffer.from(posZeroA, 'base64');
		bufA.writeBigUInt64BE(196510n, bufA.length - 8);
		const posEndA = bufA.toString('base64');
		const encB =
			'QAAAuwMAHk92ZXJkb3NlIChuYXRvcmkpIC8gbWlsbCBjb3ZlcgAEbWlsbAAAAAAAAvXQAAtBYkJyZUdiMk1uQQABACtodHRwczovL3d3dy55b3V0dWJlLmNvbS93YXRjaD92PUFiQnJlR2IyTW5BAQAwaHR0cHM6Ly9pLnl0aW1nLmNvbS92aS9BYkJyZUdiMk1uQS9tcWRlZmF1bHQuanBnAAASeW91dHViZS1maWxlLWNhY2hlAAAAAAAAAAA=';

		const trackA = { encoded: posZeroA, info: { identifier: 'OWnKOYbG23A', title: 'A' }, userData: { uid: 'uid-a' } } as unknown as Track;
		const trackB = {
			encoded: encB,
			info: { identifier: 'AbBreGb2MnA', title: 'Overdose' },
			userData: { uid: 'uid-b', requester: { id: 'related_track' } }
		} as unknown as Track;

		const player = {
			...fakePlayer(),
			currentEpoch: 3,
			repeatMode: 'off',
			node: {
				...fakePlayer().node,
				fetchPlayer: vi.fn().mockResolvedValue({ track: null })
			},
			transitionState: {
				confirmedNowPlaying: trackA,
				lastStartedEncoded: posZeroA,
				stopByCommand: false,
				preloadConsumedAt: null,
				serverConsumedTrack: null,
				lastRecordedKey: null
			},
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: 'uid-b', invalidateTimer: null },
			queue: {
				current: trackB,
				previous: [trackA],
				tracks: [],
				utils: { save: vi.fn().mockResolvedValue(undefined) }
			}
		} as unknown as CustomPlayer;

		const endEvent = { reason: 'finished', track: { encoded: posEndA, info: { identifier: 'OWnKOYbG23A' } } } as unknown as TrackEndEvent;
		const endPromise = handleMixerTrackEnd(container as never, player, endEvent);
		await vi.advanceTimersByTimeAsync(250);
		await endPromise;

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('http://localhost:2333/mixer/queue/override');
		expect(JSON.parse(init.body as string)).toEqual({
			guildId: '123456789012345678',
			epoch: 3,
			action: 'PLAY_NOW',
			encodedTrack: encB
		});
		expect(player.transitionState.confirmedNowPlaying).toBe(trackB);

		const reqId = (init.headers as Record<string, string>)['Idempotency-Key'];
		handleMixerOverridden(container as never, player, { epoch: 3, requestId: reqId, action: 'PLAY_NOW' });
		vi.useRealTimers();
	});
});

describe('자동 믹스 configuration', () => {
	const settings = {
		silenceSkip: true,
		crossfadeEnabled: true,
		crossfadeMs: 5000,
		normalizationEnabled: false,
		automixEnabled: true,
		automixMaxTempoChange: 0.06,
		automixMinConfidence: 0.3
	};
	const patchBody = (fetchMock: ReturnType<typeof vi.fn>, call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body);

	afterEach(() => vi.unstubAllGlobals());

	it('switches crossfade mode with one PATCH', async () => {
		const fetchMock = vi.fn().mockImplementation(async () => new Response('{}'));
		vi.stubGlobal('fetch', fetchMock);
		await makeMixerService().setAutomix(fakePlayer(), settings);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0];
		expect(new URL(url).pathname).toBe(`/mixer/${fakePlayer().guildId}`);
		expect(init.method).toBe('PATCH');
		expect(patchBody(fetchMock)).toEqual({ crossfade: { enabled: true, durationMs: 5000, mode: 'automix' } });
	});

	it('uses simple mode when 자동 믹스 is off', async () => {
		const fetchMock = vi.fn().mockImplementation(async () => new Response('{}'));
		vi.stubGlobal('fetch', fetchMock);
		await makeMixerService().setAutomix(fakePlayer(), { ...settings, automixEnabled: false });
		expect(patchBody(fetchMock).crossfade.mode).toBe('simple');
	});

	it('keeps the saved mode when crossfade is toggled', async () => {
		getMixerSettingsMock.mockResolvedValue({ ...settings, automixEnabled: false });
		const fetchMock = vi.fn().mockImplementation(async () => new Response('{}'));
		vi.stubGlobal('fetch', fetchMock);
		await makeMixerService().setCrossfade(fakePlayer(), true, 4000);
		expect(patchBody(fetchMock)).toEqual({ crossfade: { enabled: true, durationMs: 4000, mode: 'simple' } });
	});

	it('does not fail player setup on a node without PATCH /mixer', async () => {
		getMixerSettingsMock.mockResolvedValue(settings);
		vi.stubGlobal(
			'fetch',
			vi.fn().mockImplementation(async () => new Response('{}', { status: 404 }))
		);
		await expect(makeMixerService().pushCrossfadeConfig(fakePlayer())).resolves.toBeUndefined();
	});

	it('restores every saved section in one PATCH', async () => {
		getMixerSettingsMock.mockResolvedValueOnce({ ...settings, silenceSkip: false });
		const fetchMock = vi.fn().mockImplementation(async () => new Response('{}'));
		vi.stubGlobal('fetch', fetchMock);
		await makeMixerService().pushCrossfadeConfig(fakePlayer());
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(patchBody(fetchMock)).toEqual({
			crossfade: { enabled: true, durationMs: 5000, mode: 'automix' },
			normalization: { enabled: false },
			silenceSkip: { enabled: false }
		});
	});
});

it('sends silence skip through the settings PATCH', async () => {
	const fetchMock = vi.fn().mockImplementation(async () => new Response('{}'));
	vi.stubGlobal('fetch', fetchMock);
	await makeMixerService().setSilence(fakePlayer(), true);
	expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe(`/mixer/${fakePlayer().guildId}`);
	expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ silenceSkip: { enabled: true } });
});

describe('rebuildMixerChain (노드 이전 뒤 체인 재구성)', () => {
	function playerWithTrack(info: Record<string, unknown>, pluginFilters?: Record<string, unknown>) {
		const applyPlayerFilters = vi.fn().mockResolvedValue(undefined);
		const seek = vi.fn().mockResolvedValue(undefined);
		const player = {
			...fakePlayer(),
			position: 42_000,
			queue: { current: { info } },
			filterManager: { data: pluginFilters ? { pluginFilters } : {}, applyPlayerFilters },
			seek
		} as unknown as Player;
		return { player, applyPlayerFilters, seek };
	}

	beforeEach(() =>
		vi.stubGlobal(
			'fetch',
			vi.fn().mockImplementation(async () => new Response('{}'))
		)
	);

	it('hasMixerFilter는 mixer 플러그인 필터가 실린 플레이어만 true', () => {
		const service = makeMixerService();
		expect(service.hasMixerFilter(playerWithTrack({}, { mixer: { guildId: '1' } }).player)).toBe(true);
		expect(service.hasMixerFilter(playerWithTrack({}).player)).toBe(false);
	});

	it('이미 준비된 길드여도 필터를 다시 보낸 뒤 현재 위치로 seek한다', async () => {
		const service = makeMixerService();
		const { player, applyPlayerFilters, seek } = playerWithTrack({ isSeekable: true, isStream: false });
		await service.ensureMixerFilter(player);
		applyPlayerFilters.mockClear();

		await service.rebuildMixerChain(player);

		expect(applyPlayerFilters).toHaveBeenCalledTimes(1);
		expect(seek).toHaveBeenCalledWith(42_000);
		expect(applyPlayerFilters.mock.invocationCallOrder[0]).toBeLessThan(seek.mock.invocationCallOrder[0]);
	});

	it('스트림은 seek하지 않는다', async () => {
		const service = makeMixerService();
		const { player, seek } = playerWithTrack({ isSeekable: false, isStream: true });
		await service.rebuildMixerChain(player);
		expect(seek).not.toHaveBeenCalled();
	});
});

describe('MixerService overlap elapsed time', () => {
	afterEach(() => vi.useRealTimers());

	it('reports how long the incoming track has played since its overlap began', () => {
		vi.useFakeTimers();
		const service = makeMixerService();
		service.observeMixerEvent({ op: 'mixer', type: 'overlapStart', guildId: 'g', track: { identifier: 'next' } });
		vi.advanceTimersByTime(6000);
		service.observeMixerEvent({ op: 'mixer', type: 'overlapEnd', guildId: 'g' });
		expect(service.overlapElapsedMs('g', 'next')).toBe(6000);
		expect(service.overlapElapsedMs('g', 'other')).toBe(0);
		vi.advanceTimersByTime(60_000);
		expect(service.overlapElapsedMs('g', 'next')).toBe(0);
	});
});
