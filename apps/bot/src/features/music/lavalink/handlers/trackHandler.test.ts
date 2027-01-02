import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import type { Track, TrackEndEvent, TrackStartEvent } from 'lavalink-client';
import { TrackHandler } from './trackHandler.ts';
import { RelatedTrackHistory } from '../player/relatedTrackHistory.ts';
import { RequesterMemory } from '../player/requesterMemory.ts';

const {
	getSubLogger,
	reportPlaybackEvent,
	playerNotifierUpdate,
	publishPlayerState,
	publishPlayerEnded,
	clearPlayerStateTracker,
	getInFlightRelatedFetch,
	queueRelatedUpfront,
	fetchYouTubeChapters,
	mixerService
} = vi.hoisted(() => ({
	getSubLogger: vi.fn(),
	reportPlaybackEvent: vi.fn(),
	playerNotifierUpdate: vi.fn(),
	publishPlayerState: vi.fn(),
	publishPlayerEnded: vi.fn(),
	clearPlayerStateTracker: vi.fn(),
	getInFlightRelatedFetch: vi.fn(() => undefined),
	queueRelatedUpfront: vi.fn(async () => undefined),
	fetchYouTubeChapters: vi.fn(async () => []),
	mixerService: {
		markUnmanaged: vi.fn(),
		isPreloaded: vi.fn(() => false),
		skip: vi.fn(),
		clearNext: vi.fn(),
		primeForPlay: vi.fn(),
		takePreloadedIdentifier: vi.fn(() => null)
	}
}));
const stubLogger = { trace: vi.fn(), debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

vi.mock('../playerStatePublisher.ts', () => ({ publishPlayerState, publishPlayerEnded, clearPlayerStateTracker }));
vi.mock('../autoPlayRelated.ts', () => ({ getInFlightRelatedFetch, queueRelatedUpfront }));
vi.mock('../../../../services/crawlerClient.ts', () => ({ fetchYouTubeChapters }));
vi.mock('@sentry/node', () => ({
	withScope: vi.fn((callback: (scope: { setTag: (key: string, value: string) => void }) => void) => callback({ setTag: vi.fn() })),
	captureException: vi.fn()
}));

const container: Record<string, any> = {
	logger: { getSubLogger },
	playerNotifier: { updateController: playerNotifierUpdate, updateSoon: playerNotifierUpdate },
	mixerService,
	playbackReporter: { reportPlaybackEvent },
	redisStore: { getPlayerSaver: () => ({ set: vi.fn(async () => undefined) }) },
	voiceStatus: { showTrack: vi.fn(), clear: vi.fn(), moveTo: vi.fn() },
	incidentNotice: { appendTo: async (message: string) => message },
	sponsorBlockService: { startTrack: vi.fn(), stop: vi.fn(), tick: vi.fn(), prefetch: vi.fn(), queueChanged: vi.fn() }
};

function makeHandler() {
	const buildTrack = vi.fn((payload: { encoded: string; info?: Record<string, unknown> }) => ({
		encoded: payload.encoded,
		info: payload.info ?? {},
		requester: undefined
	}));
	const manager = { on: vi.fn(), off: vi.fn(), utils: { buildTrack }, removeAllListeners: vi.fn() };
	const handler = new TrackHandler(container as never, manager as never);
	return { handler: handler as unknown as { [key: string]: any }, buildTrack, manager };
}

function track(encoded: string, identifier?: string): Track {
	return { encoded, info: { identifier, title: `title-${encoded}` }, requester: { id: 'user-1' } } as unknown as Track;
}

function startEvent(encoded?: string, identifier?: string): TrackStartEvent {
	return { track: encoded ? { encoded, info: { identifier } } : null } as unknown as TrackStartEvent;
}

beforeEach(() => setConfigForTesting(makeTestConfig()));
afterEach(() => setConfigForTesting(null));

describe('resolveStartedTrack', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
	});

	it('keeps the client track when the payload has no encoded id', () => {
		const { handler, buildTrack } = makeHandler();
		const clientTrack = track('client-enc', 'id-a');
		const player = { guildId: 'g', queue: { tracks: [] } };
		const resolved = handler.trackStartOrchestrator.resolveStartedTrack(player, clientTrack, startEvent());
		expect(resolved).toBe(clientTrack);
		expect(buildTrack).not.toHaveBeenCalled();
	});

	it('keeps the client track when the payload encoded id matches it', () => {
		const { handler } = makeHandler();
		const clientTrack = track('same-enc', 'id-a');
		const player = { guildId: 'g', queue: { tracks: [] } };
		expect(handler.trackStartOrchestrator.resolveStartedTrack(player, clientTrack, startEvent('same-enc', 'id-a'))).toBe(clientTrack);
	});

	it('prefers the client track when identifiers match even though encoded ids differ (stale server metadata)', () => {
		const { handler, buildTrack } = makeHandler();
		const clientTrack = track('client-enc', 'id-a');
		const player = { guildId: 'g', queue: { tracks: [] } };
		expect(handler.trackStartOrchestrator.resolveStartedTrack(player, clientTrack, startEvent('server-enc', 'id-a'))).toBe(clientTrack);
		expect(buildTrack).not.toHaveBeenCalled();
	});

	it('resolves to the queued track object when the payload identifier matches a queued track', () => {
		const { handler, buildTrack } = makeHandler();
		const clientTrack = track('client-enc', 'id-a');
		const queued = track('queued-enc', 'id-b');
		const player = { guildId: 'g', queue: { tracks: [queued] } };
		const resolved = handler.trackStartOrchestrator.resolveStartedTrack(player, clientTrack, startEvent('server-enc', 'id-b'));
		expect(resolved).toBe(queued);
		expect(buildTrack).not.toHaveBeenCalled();
	});

	it('falls back to the server payload track when nothing matches', () => {
		const { handler, buildTrack } = makeHandler();
		const clientTrack = track('client-enc', 'id-a');
		const player = { guildId: 'g', queue: { tracks: [] } };
		const resolved = handler.trackStartOrchestrator.resolveStartedTrack(player, clientTrack, startEvent('server-enc', 'id-z'));
		expect(buildTrack).toHaveBeenCalledWith(expect.objectContaining({ encoded: 'server-enc' }), undefined);
		expect(resolved).toEqual(expect.objectContaining({ encoded: 'server-enc' }));
	});
});

describe('isTransitionAlreadyStarted', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
	});

	it('treats a track end for the last started track as an in-progress transition', () => {
		const { handler } = makeHandler();
		const player = { transitionState: { lastStartedEncoded: 'started-enc' } };
		expect(handler.isTransitionAlreadyStarted(player, track('started-enc'))).toBe(false);
	});

	it('detects an already-started transition when the ended track differs from the last started one', () => {
		const { handler } = makeHandler();
		const player = { transitionState: { lastStartedEncoded: 'started-enc' } };
		expect(handler.isTransitionAlreadyStarted(player, track('old-enc'))).toBe(true);
	});

	it('returns false for non-string encoded ids or missing history', () => {
		const { handler } = makeHandler();
		const player = { transitionState: { lastStartedEncoded: null } };
		expect(handler.isTransitionAlreadyStarted(player, track('old-enc'))).toBe(false);
		expect(handler.isTransitionAlreadyStarted(player, null)).toBe(false);
	});

	it('treats a track end with non-zero Lavaplayer position trailer as the same started track', () => {
		const { handler } = makeHandler();
		const posZero =
			'QAAA4QMANe2YgeuqheuPhOykkSDpnanlkb3pgZPkuK0gKEFpTkEgVEhFIEVORCkgLyBtaWxsIGNvdmVyAARtaWxsAAAAAAADAYgAC09XbktPWWJHMjNBAAEAK2h0dHBzOi8vd3d3LnlvdXR1YmUuY29tL3dhdGNoP3Y9T1duS09ZYkcyM0EBAD9odHRwczovL2kueXRpbWcuY29tL3ZpL09XbktPWWJHMjNBL21heHJlc2RlZmF1bHQuanBnP3Y9NjkxMTcwYjYAABJ5b3V0dWJlLWZpbGUtY2FjaGUAAAAAAAAAAA==';
		const buf = Buffer.from(posZero, 'base64');
		buf.writeBigUInt64BE(196510n, buf.length - 8);
		const posEnd = buf.toString('base64');
		const player = { transitionState: { lastStartedEncoded: posZero } };
		expect(posEnd).not.toBe(posZero);
		expect(handler.isTransitionAlreadyStarted(player, track(posEnd, 'OWnKOYbG23A'))).toBe(false);
	});
});

describe('trackError 사유 보고 (상태 페이지 최근 재생 오류)', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
		reportPlaybackEvent.mockClear();
		Object.assign(container, {
			mixerService: {
				consumePreloaded: () => false,
				skip: vi.fn().mockResolvedValue(undefined),
				markUnmanaged: vi.fn()
			}
		});
	});

	function playerStub() {
		return { guildId: 'g-1', consecutiveErrors: 0, queue: { tracks: [{}] } };
	}

	it('reports the lavalink exception message as the reason', async () => {
		const { handler } = makeHandler();
		await handler.handleTrackError(playerStub(), track('enc-1'), {
			exception: { severity: 'COMMON', message: 'This video is age restricted', cause: 'cause', causeStackTrace: '' },
			error: 'fallback'
		});
		expect(reportPlaybackEvent).toHaveBeenCalledWith(
			'g-1',
			'track_error',
			expect.anything(),
			expect.objectContaining({ reason: 'This video is age restricted', consecutiveErrors: 1 })
		);
	});

	it('falls back to the exception cause when the message is empty', async () => {
		const { handler } = makeHandler();
		await handler.handleTrackError(playerStub(), track('enc-1'), {
			exception: { severity: 'COMMON', message: '  ', cause: 'Video unavailable', causeStackTrace: '' },
			error: ''
		});
		expect(reportPlaybackEvent).toHaveBeenCalledWith(
			'g-1',
			'track_error',
			expect.anything(),
			expect.objectContaining({ reason: 'Video unavailable' })
		);
	});

	it('truncates long reasons to the data-api limit of 200 chars', async () => {
		const { handler } = makeHandler();
		await handler.handleTrackError(playerStub(), track('enc-1'), {
			exception: { severity: 'FAULT', message: 'x'.repeat(500), cause: '', causeStackTrace: '' },
			error: ''
		});
		expect(reportPlaybackEvent.mock.calls[0][3].reason).toHaveLength(200);
	});

	it('redacts TTS stream tokens from the reported reason', async () => {
		const { handler } = makeHandler();
		await handler.handleTrackError(playerStub(), track('enc-1'), {
			exception: {
				severity: 'COMMON',
				message: 'Not found: http://router:8000/tts/stream/0123456789abcdef0123456789abcdef',
				cause: '',
				causeStackTrace: ''
			},
			error: ''
		});
		const reason = reportPlaybackEvent.mock.calls[0][3].reason as string;
		expect(reason).toContain('/tts/stream/[redacted]');
		expect(reason).not.toContain('0123456789abcdef');
	});

	it('omits the reason key when the payload carries no text', async () => {
		const { handler } = makeHandler();
		await handler.handleTrackError(playerStub(), track('enc-1'), {
			exception: { severity: 'COMMON', message: '', cause: '', causeStackTrace: '' },
			error: ''
		});
		expect(reportPlaybackEvent.mock.calls[0][3]).toEqual({ consecutiveErrors: 1 });
	});
});

function transitionPlayer(serverResponse: unknown) {
	return {
		guildId: 'g',
		queue: { current: null, tracks: [], previous: [] },
		playing: true,
		paused: false,
		transitionState: { stopByCommand: false, lastStartedEncoded: null, preloadConsumedAt: null },
		node: { fetchPlayer: vi.fn(async () => serverResponse) },
		play: vi.fn()
	} as unknown as { [key: string]: any };
}

describe('reconcileNowPlaying', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	it('restores the started track when the server is playing the same video', async () => {
		const { handler } = makeHandler();
		const started = track('started-enc', 'id-a');
		const displaced = track('displaced-enc', 'id-x');
		const player = transitionPlayer({ track: { encoded: 'server-enc', info: { identifier: 'id-a' } }, paused: false });
		player.queue.current = displaced;
		player.transitionState.lastStartedEncoded = 'started-enc';

		await handler.playbackWatchdog.reconcileNowPlaying(player, started, 'started-enc');

		expect(player.queue.current).toBe(started);
		expect(player.queue.tracks[0]).toBe(displaced);
	});

	it('follows the server when it is playing a different track', async () => {
		const { handler } = makeHandler();
		const started = track('started-enc', 'id-a');
		const displaced = track('displaced-enc', 'id-x');
		const player = transitionPlayer({ track: { encoded: 'server-enc', info: { identifier: 'id-z' } }, paused: false });
		player.queue.current = displaced;
		player.transitionState.lastStartedEncoded = 'started-enc';

		await handler.playbackWatchdog.reconcileNowPlaying(player, started, 'started-enc');

		expect(player.queue.current).toEqual(expect.objectContaining({ encoded: 'server-enc' }));
		expect(player.transitionState.lastStartedEncoded).toBe('server-enc');
	});

	it('does not resurrect a finished queue when the server has no track', async () => {
		const { handler } = makeHandler();
		const started = track('started-enc', 'id-a');
		const displaced = track('displaced-enc', 'id-x');
		const player = transitionPlayer({ track: null, paused: false });
		player.queue.current = displaced;
		player.transitionState.lastStartedEncoded = 'started-enc';

		await handler.playbackWatchdog.reconcileNowPlaying(player, started, 'started-enc');

		expect(player.queue.current).toBe(displaced);
		expect(playerNotifierUpdate).not.toHaveBeenCalled();
	});

	it('restores conservatively when the server cannot be queried', async () => {
		const { handler } = makeHandler();
		const started = track('started-enc', 'id-a');
		const player = transitionPlayer(null);
		(player.node.fetchPlayer as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
		player.queue.current = track('displaced-enc', 'id-x');
		player.transitionState.lastStartedEncoded = 'started-enc';

		await handler.playbackWatchdog.reconcileNowPlaying(player, started, 'started-enc');

		expect(player.queue.current).toBe(started);
	});

	it('reconciles through the timer after the delay', async () => {
		const { handler } = makeHandler();
		const started = track('started-enc', 'id-a');
		const player = transitionPlayer({ track: { encoded: 'started-enc', info: { identifier: 'id-a' } }, paused: false });
		player.queue.current = started;
		handler.setLastStarted(player, started);
		player.queue.current = track('displaced-enc', 'id-x');

		await vi.advanceTimersByTimeAsync(900);

		expect(player.queue.current).toBe(started);
	});
});

describe('startClientOwnedTrack race handling', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	it('stamps the current track only when the server agrees with it', async () => {
		const { handler } = makeHandler();
		const current = track('client-enc', 'id-b');
		const player = transitionPlayer({ track: { encoded: 'server-enc', info: { identifier: 'id-b' } }, paused: false });
		player.queue.current = current;

		await handler.startClientOwnedTrack(player);

		expect(player.transitionState.lastStartedEncoded).toBe('client-enc');
		expect(player.play).not.toHaveBeenCalled();
	});

	it('서버에 mixer 무음 캐리어만 있으면 캐리어를 밀어내고 다음 곡을 시작한다', async () => {
		const { handler } = makeHandler();
		resetSpies();
		stubPlaybackContainer();
		const player = transitionPlayer({ track: null, paused: false, idleCarrier: true });
		player.queue.current = track('next-enc', 'id-next');

		await handler.startClientOwnedTrack(player);

		expect(player.play).toHaveBeenCalledExactlyOnceWith({ noReplace: false });
		handler.cleanup();
	});

	it('정지 명령 뒤에는 클라 전이로 곡을 시작하지 않는다', async () => {
		const { handler } = makeHandler();
		const player = transitionPlayer({ track: null, paused: false });
		player.queue.current = track('late-enc', 'id-late');
		player.transitionState.stopByCommand = true;

		await handler.startClientOwnedTrack(player);

		expect(player.node.fetchPlayer).not.toHaveBeenCalled();
		expect(player.play).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('follows the server track when the client advance lost the race', async () => {
		const { handler } = makeHandler();
		const player = transitionPlayer({ track: { encoded: 'server-enc', info: { identifier: 'id-a' } }, paused: false });
		player.queue.current = track('client-enc', 'id-b');

		await handler.startClientOwnedTrack(player);

		expect(player.queue.current).toEqual(expect.objectContaining({ encoded: 'server-enc' }));
		expect(player.transitionState.lastStartedEncoded).toBe('server-enc');
		expect(player.play).not.toHaveBeenCalled();
	});

	it('서버가 곡을 재생 중이면 어긋난 playing 플래그를 서버에 맞춘다', async () => {
		const { handler } = makeHandler();
		const player = transitionPlayer({ track: { encoded: 'server-enc', info: { identifier: 'id-b' } }, paused: false });
		player.queue.current = track('client-enc', 'id-b');
		player.playing = false;

		await handler.startClientOwnedTrack(player);

		expect(player.playing).toBe(true);
		expect(player.play).not.toHaveBeenCalled();
	});

	it('play가 거부되면 오류는 던지되 복구용 watchdog은 남긴다 (무음 정체 방지)', async () => {
		const { handler } = makeHandler();
		resetSpies();
		stubPlaybackContainer();
		const player = transitionPlayer(null);
		player.queue.current = track('client-enc', 'id-b');
		player.play = vi.fn().mockRejectedValue(new Error('REST 500'));

		await expect(handler.startClientOwnedTrack(player)).rejects.toThrow('REST 500');

		expect(handler.hasWatchdog('g')).toBe(true);
		handler.cleanup();
	});
});

describe('resolveStartedTrack with a server-consumed preheat', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
	});

	it('uses the consumed preheat over the server payload when the track left the queue', () => {
		const { handler, buildTrack } = makeHandler();
		const clientTrack = track('client-enc', 'id-a');
		const consumed = track('fresh-enc', 'id-z');
		const player = {
			guildId: 'g',
			queue: { tracks: [] },
			transitionState: { serverConsumedTrack: consumed }
		};
		const resolved = handler.trackStartOrchestrator.resolveStartedTrack(player, clientTrack, startEvent('server-enc', 'id-z'), null);
		expect(resolved).toBe(consumed);
		expect(buildTrack).not.toHaveBeenCalled();
	});
});

describe('handleTrackEnd: overlap abort 직후 진행 분기', () => {
	beforeEach(() => {
		getSubLogger.mockReturnValue(stubLogger);
		reportPlaybackEvent.mockClear();
		Object.assign(container, {
			chatTtsService: { isTtsEnded: vi.fn(() => false) }
		});
	});

	function endPlayer() {
		return {
			guildId: 'g-1',
			queue: { current: track('b-enc', 'id-b'), tracks: [] },
			transitionState: { stopByCommand: false, lastStartedEncoded: 'a-enc', preloadConsumedAt: null }
		} as unknown as { [key: string]: any };
	}

	it('TTS 클립의 trackEnd는 data-api로 보고하지 않는다', () => {
		const { handler } = makeHandler();
		const player = endPlayer();
		Object.assign(container, {
			chatTtsService: { isTtsEnded: vi.fn(() => true), scrubTtsClips: vi.fn() }
		});
		const ttsTrack = {
			encoded: 'tts-enc',
			info: { identifier: 'http://router:8000/tts/stream/0123456789abcdef0123456789abcdef', title: 'tts' },
			requester: { id: 'chat_tts_clip' }
		} as unknown as Track;

		handler.handleTrackEnd(player, ttsTrack, { reason: 'replaced' });

		expect(reportPlaybackEvent).not.toHaveBeenCalled();
	});

	it('abort 직후엔 v2 플러그인 전이로 위임되고 클라이언트 소유 진행은 생략된다', () => {
		const { handler } = makeHandler();
		const player = endPlayer();
		Object.assign(container, { mixerService: { consumePreloaded: vi.fn(() => true), consumeOverlapAbort: vi.fn(() => true) } });
		handler.armWatchdog = vi.fn();
		handler.startClientOwnedTrack = vi.fn(() => Promise.resolve());

		handler.handleTrackEnd(player, track('a-enc', 'id-a'), { reason: 'finished' });

		expect(handler.startClientOwnedTrack).not.toHaveBeenCalled();
		expect(handler.armWatchdog).not.toHaveBeenCalled();
		expect(player.transitionState.preloadConsumedAt).toBeNull();
	});

	it('abort가 없으면 v2 전이로 위임되고 abort 기록은 서버 소유 관망을 유지한다', () => {
		const { handler } = makeHandler();
		const player = endPlayer();
		Object.assign(container, { mixerService: { consumePreloaded: vi.fn(() => true), consumeOverlapAbort: vi.fn(() => false) } });
		handler.armWatchdog = vi.fn();
		handler.startClientOwnedTrack = vi.fn(() => Promise.resolve());

		handler.handleTrackEnd(player, track('a-enc', 'id-a'), { reason: 'finished' });

		expect(player.transitionState.preloadConsumedAt).toBeNull();
		expect(handler.startClientOwnedTrack).not.toHaveBeenCalled();
	});

	it('예열이 없으면 v2 전이로 위임되고 abort 기록은 소비되지 않는다', () => {
		const { handler } = makeHandler();
		const player = endPlayer();
		const consumeOverlapAbort = vi.fn(() => true);
		Object.assign(container, { mixerService: { consumePreloaded: vi.fn(() => false), consumeOverlapAbort } });
		handler.startClientOwnedTrack = vi.fn(() => Promise.resolve());

		handler.handleTrackEnd(player, track('a-enc', 'id-a'), { reason: 'finished' });

		expect(consumeOverlapAbort).not.toHaveBeenCalled();
		expect(handler.startClientOwnedTrack).not.toHaveBeenCalled();
	});

	it('β 순서에서 신곡이 이미 시작된 뒤 도착한 구곡 finished trackEnd는 클라이언트 진행 및 watchdog을 건너뛴다', () => {
		const { handler } = makeHandler();
		const player = endPlayer();
		player.transitionState.lastStartedEncoded = 'b-enc';
		player.queue.current = track('b-enc', 'id-b');
		const consumePreloaded = vi.fn(() => false);
		Object.assign(container, { mixerService: { consumePreloaded, consumeOverlapAbort: vi.fn(() => false) } });
		handler.armWatchdog = vi.fn();
		handler.startClientOwnedTrack = vi.fn(() => Promise.resolve());

		handler.handleTrackEnd(player, track('b-enc', 'id-b'), {
			reason: 'finished',
			track: { encoded: 'a-enc', info: { identifier: 'id-a' } }
		} as unknown as TrackEndEvent);

		expect(handler.startClientOwnedTrack).not.toHaveBeenCalled();
		expect(handler.armWatchdog).not.toHaveBeenCalled();
		expect(consumePreloaded).not.toHaveBeenCalled();
	});
});

function ttsTrack(encoded: string, identifier?: string): Track {
	return { encoded, info: { identifier, title: `title-${encoded}` }, requester: { id: 'chat_tts_clip' } } as unknown as Track;
}

function fullPlayer(overrides: Record<string, unknown> = {}) {
	return {
		relatedTrackHistory: new RelatedTrackHistory(),
		guildId: 'g-1',
		consecutiveErrors: 0,
		playing: false,
		paused: false,
		textChannelId: 'tc-1',
		chapters: [],
		chaptersTrackIdentifier: null,
		queue: { current: null, tracks: [] as unknown[], previous: [] as unknown[] },
		transitionState: {
			stopByCommand: false,
			lastStartedEncoded: null as string | null,
			preloadConsumedAt: null as number | null,
			confirmedNowPlaying: null,
			serverConsumedTrack: null
		},
		node: { fetchPlayer: vi.fn(async () => ({ track: null, paused: false })) },
		play: vi.fn(async () => undefined),
		stopPlaying: vi.fn(async () => undefined),
		disconnect: vi.fn(async () => undefined),
		...overrides
	} as unknown as { [key: string]: any };
}

const channelSend = vi.fn(async (_payload: unknown) => undefined);
const handlerBin: Array<{ [key: string]: any }> = [];

function makeTrackedHandler() {
	const made = makeHandler();
	handlerBin.push(made.handler);
	return made;
}

function stubPlaybackContainer(mixerOverrides: Record<string, unknown> = {}) {
	Object.assign(container, {
		mixerService: {
			isOverlapActive: vi.fn(() => false),
			ensureMixerFilter: vi.fn(async () => undefined),
			preloadUpcoming: vi.fn(async () => true),
			markUnmanaged: vi.fn(),
			skip: vi.fn(async () => undefined),
			clearNext: vi.fn(async () => undefined),
			primeForPlay: vi.fn(async () => undefined),
			...mixerOverrides
		},
		trackService: { recordPlay: vi.fn(async () => undefined) },
		playerNotifier: {
			updateController: playerNotifierUpdate,
			updateSoon: vi.fn(),
			onTrackStart: vi.fn(async () => undefined),
			deleteController: vi.fn(async () => undefined)
		},
		chatTtsService: {
			isTtsEnded: vi.fn(() => false),
			drainSoloQueueToAnnounce: vi.fn(async () => undefined),
			keepAliveForTts: vi.fn(async () => undefined),
			clearGuild: vi.fn(),
			clearSoloQueue: vi.fn(),
			seedNextSoloClip: vi.fn(async () => false),
			scrubTtsClips: vi.fn()
		},
		client: { channels: { cache: { get: vi.fn(() => ({ isSendable: () => true, send: channelSend })) } } }
	});
	return {
		mixer: container.mixerService as unknown as { [key: string]: ReturnType<typeof vi.fn> },
		tracks: container.trackService as unknown as { [key: string]: ReturnType<typeof vi.fn> },
		notifier: container.playerNotifier as unknown as { [key: string]: ReturnType<typeof vi.fn> },
		chatTts: container.chatTtsService as unknown as { [key: string]: ReturnType<typeof vi.fn> }
	};
}

function resetSpies() {
	getSubLogger.mockReturnValue(stubLogger);
	reportPlaybackEvent.mockClear();
	playerNotifierUpdate.mockClear();
	publishPlayerState.mockClear();
	publishPlayerEnded.mockClear();
	clearPlayerStateTracker.mockClear();
	queueRelatedUpfront.mockClear();
	channelSend.mockClear();
}

function afterEachCleanup() {
	for (const handler of handlerBin.splice(0)) handler.cleanup();
	vi.useRealTimers();
}

describe('handleTrackStart (시작 확정과 mixer wiring)', () => {
	beforeEach(() => {
		resetSpies();
		stubPlaybackContainer();
	});
	afterEach(afterEachCleanup);

	it('시작한 곡을 NOWPLAYING으로 확정하고 리포트·히스토리·컨트롤러 알림을 보낸다', async () => {
		const { handler } = makeTrackedHandler();
		const { mixer, tracks, notifier, chatTts } = stubPlaybackContainer();
		const player = fullPlayer();
		const started = track('a-enc', 'id-a');

		await handler.handleTrackStart(player, started, startEvent('a-enc', 'id-a'));

		expect(player.transitionState.confirmedNowPlaying).toBe(started);
		expect(player.relatedTrackHistory.has(started)).toBe(true);
		expect(player.transitionState.serverConsumedTrack).toBeNull();
		expect(player.transitionState.preloadConsumedAt).toBeNull();
		expect(player.transitionState.lastStartedEncoded).toBe('a-enc');
		expect(player.consecutiveErrors).toBe(0);
		expect(reportPlaybackEvent).toHaveBeenCalledWith('g-1', 'track_start', started);
		expect(publishPlayerState).toHaveBeenCalledWith(expect.anything(), player, { immediate: true, source: 'trackStart' });
		expect(mixer.ensureMixerFilter).toHaveBeenCalledWith(player);
		expect(mixer.preloadUpcoming).toHaveBeenCalledWith(player);
		expect(queueRelatedUpfront).not.toHaveBeenCalled();
		expect(notifier.onTrackStart).toHaveBeenCalledWith(player);
		expect(chatTts.drainSoloQueueToAnnounce).toHaveBeenCalledWith(player);
		expect(tracks.recordPlay).toHaveBeenCalledWith('g-1', started);
	});

	it('ISRC로 확인된 곡명과 가수를 받으면 플레이어를 다시 그린다', async () => {
		const { handler } = makeTrackedHandler();
		const { tracks, notifier } = stubPlaybackContainer();
		const player = fullPlayer();
		tracks.recordPlay.mockResolvedValue({ title: 'Lemon', artist: '米津玄師' } as never);

		await handler.handleTrackStart(player, track('a-enc', 'id-a'), startEvent('a-enc', 'id-a'));
		await vi.waitFor(() => expect(notifier.updateSoon).toHaveBeenCalledWith(player));

		expect(player.verifiedNames).toEqual({ identifier: 'id-a', title: 'Lemon', artist: '米津玄師' });
	});

	it('정지 이후 늦게 도착한 trackStart는 stopByCommand를 해제하지 않는다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const player = fullPlayer();
		player.transitionState.stopByCommand = true;
		const started = track('a-enc', 'id-a');

		await handler.handleTrackStart(player, started, startEvent('a-enc', 'id-a'));

		expect(player.transitionState.stopByCommand).toBe(true);
	});

	it('이전 전이에서 남은 watchdog과 advance-pending 타이머를 정리한다', async () => {
		vi.useFakeTimers();
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const player = fullPlayer();
		const started = track('a-enc', 'id-a');
		handler.armWatchdog(player);
		handler.queueAdvancer.setAdvancePending('g-1');
		expect(vi.getTimerCount()).toBe(2);

		await handler.handleTrackStart(player, started, startEvent('a-enc', 'id-a'));

		expect(vi.getTimerCount()).toBe(1);
	});

	it('믹서가 SponsorBlock 시작 위치로 예약한 곡은 그 위치를 재생 기준점으로 쓴다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const player = fullPlayer({ mixerRuntime: { transitionSeq: 0, armedStart: { encoded: 'b-enc', startMs: 15000 } } });
		const started = track('b-enc', 'id-b');

		await handler.handleTrackStart(player, started, startEvent('b-enc', 'id-b'));

		expect(player.lastPosition).toBe(15000);
		expect(container.sponsorBlockService.startTrack).toHaveBeenCalledWith(player, started, 15000);
		expect(player.mixerRuntime.armedStart).toBeNull();
	});

	it('크로스페이드가 이미 진행된 시간만큼 재생 기준점을 앞으로 당긴다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer({ overlapElapsedMs: vi.fn(() => 6000) });
		const player = fullPlayer({ mixerRuntime: { transitionSeq: 0, armedStart: { encoded: 'b-enc', startMs: 15000 } } });

		await handler.handleTrackStart(player, track('b-enc', 'id-b'), startEvent('b-enc', 'id-b'));

		expect(player.lastPosition).toBe(21000);
		expect(container.mixerService.overlapElapsedMs).toHaveBeenCalledWith('g-1', 'id-b');
	});

	it('한 곡 반복으로 같은 곡이 예약 위치에서 다시 시작해도 기준점을 맞춘다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const player = fullPlayer({ lastPosition: 170000, mixerRuntime: { transitionSeq: 0, armedStart: { encoded: 'b-enc', startMs: 15000 } } });
		player.transitionState.lastStartedEncoded = 'b-enc';

		await handler.handleTrackStart(player, track('b-enc', 'id-b'), startEvent('b-enc', 'id-b'));

		expect(player.lastPosition).toBe(15000);
	});

	it('예약과 다른 곡이 시작되면 0부터 재생한 것으로 보고 예약 기록은 남긴다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const armedStart = { encoded: 'b-enc', startMs: 15000 };
		const player = fullPlayer({ mixerRuntime: { transitionSeq: 0, armedStart } });
		const started = track('c-enc', 'id-c');

		await handler.handleTrackStart(player, started, startEvent('c-enc', 'id-c'));

		expect(player.lastPosition).toBe(0);
		expect(container.sponsorBlockService.startTrack).toHaveBeenCalledWith(player, started, undefined);
		expect(player.mixerRuntime.armedStart).toBe(armedStart);
	});

	it('로컬 대기열에서 사라진 추천곡이 서버에서 시작되면 봇 대신 추천곡으로 표시한다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const relatedPicks = new RelatedTrackHistory();
		relatedPicks.remember({ info: { identifier: 'id-r' } } as unknown as Track);
		const player = fullPlayer({ relatedPicks, queue: { current: track('x-enc', 'id-x'), tracks: [], previous: [] } });

		await handler.handleTrackStart(player, player.queue.current, startEvent('r-enc', 'id-r'));

		expect(player.queue.current.requester).toEqual({ id: 'related_track', username: null });
	});

	it('사용자가 신청한 곡을 서버 정보로 다시 만들어도 봇이 아니라 그 사용자가 신청자다', async () => {
		const { handler, buildTrack, manager } = makeTrackedHandler();
		const { tracks } = stubPlaybackContainer();
		Object.assign(manager, { options: { client: { id: 'bot' } } });
		buildTrack.mockImplementation((payload) => ({ ...payload, requester: { id: 'bot' } }) as never);
		const requesters = new RequesterMemory();
		requesters.remember({ ...track('client-enc', 'id-u'), requester: { id: 'user', username: '당면' } } as unknown as Track);
		const start = (identifier: string) => {
			const player = fullPlayer({ requesters, queue: { current: track('x-enc', 'id-x'), tracks: [], previous: [] } });
			return handler.handleTrackStart(player, player.queue.current, startEvent('server-enc', identifier)).then(() => player.queue.current);
		};

		expect((await start('id-u')).requester).toEqual({ id: 'user', username: '당면' });
		expect(tracks.recordPlay).toHaveBeenLastCalledWith('g-1', expect.objectContaining({ requester: { id: 'user', username: '당면' } }));
		expect((await start('id-unknown')).requester).toBeUndefined();
	});

	it('추천한 적 없는 곡의 신청자는 건드리지 않는다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const player = fullPlayer({ relatedPicks: new RelatedTrackHistory(), queue: { current: track('x-enc', 'id-x'), tracks: [], previous: [] } });

		await handler.handleTrackStart(player, player.queue.current, startEvent('u-enc', 'id-u'));

		expect(player.queue.current.requester).toBeUndefined();
	});

	it('TTS 클립 시작은 컨트롤러 알림과 히스토리 기록을 생략한다', async () => {
		const { handler } = makeTrackedHandler();
		const { tracks, notifier, chatTts } = stubPlaybackContainer();
		const player = fullPlayer();
		const clip = ttsTrack('tts-enc', 'id-t');

		await handler.handleTrackStart(player, clip, startEvent('tts-enc', 'id-t'));

		expect(player.transitionState.confirmedNowPlaying).toBe(clip);
		expect(player.transitionState.lastStartedEncoded).toBe('tts-enc');
		expect(notifier.onTrackStart).not.toHaveBeenCalled();
		expect(chatTts.drainSoloQueueToAnnounce).not.toHaveBeenCalled();
		expect(tracks.recordPlay).not.toHaveBeenCalled();
		expect(player.relatedTrackHistory.toJSON()).toEqual([]);
		expect(reportPlaybackEvent).toHaveBeenCalledWith('g-1', 'track_start', clip);
	});
});

describe('start → end → advance (클라이언트 소유 전이)', () => {
	beforeEach(() => {
		resetSpies();
		stubPlaybackContainer();
	});
	afterEach(afterEachCleanup);

	it('비예열 길드에서 finished trackEnd가 v2 전이로 위임되고 fallback watchdog을 안다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer({
			consumePreloaded: vi.fn(() => false),
			consumeOverlapAbort: vi.fn(() => false)
		});
		handler.armWatchdog = vi.fn();
		handler.startClientOwnedTrack = vi.fn(() => Promise.resolve());
		const player = fullPlayer();

		handler.handleTrackEnd(player, track('a-enc', 'id-a'), { reason: 'finished' });

		expect(reportPlaybackEvent).toHaveBeenCalledWith('g-1', 'track_end', expect.anything(), { reason: 'finished' });
		expect(handler.startClientOwnedTrack).not.toHaveBeenCalled();
	});
});

describe('handleTrackFailure (stuck/error 공통 복구)', () => {
	beforeEach(() => {
		resetSpies();
		stubPlaybackContainer();
	});
	afterEach(afterEachCleanup);

	it('중간 오류는 연속 오류를 누적하고 다음 곡으로 조용히 스킵한다', async () => {
		const { handler } = makeTrackedHandler();
		const { mixer } = stubPlaybackContainer();
		const player = fullPlayer();
		player.queue.tracks = [{}];

		await handler.handleTrackStuck(player, track('c-enc', 'id-c'), {});

		expect(player.consecutiveErrors).toBe(1);
		expect(reportPlaybackEvent).toHaveBeenCalledWith('g-1', 'track_stuck', expect.anything(), { consecutiveErrors: 1 });
		expect(mixer.skip).toHaveBeenCalledWith(player);
		expect(channelSend).not.toHaveBeenCalled();
	});

	it('trackError는 직접 스킵하지 않고 trackEnd(loadFailed)의 전진에 맡긴다', async () => {
		vi.useFakeTimers();
		const { handler } = makeTrackedHandler();
		const { mixer } = stubPlaybackContainer();
		const player = fullPlayer();
		player.queue.tracks = [{}];

		await handler.handleTrackError(player, track('c-enc', 'id-c'), {
			exception: { severity: 'FAULT', message: 'boom', cause: '', causeStackTrace: '' },
			error: ''
		});

		expect(mixer.skip).not.toHaveBeenCalled();
		expect(handler.hasWatchdog('g-1')).toBe(true);
	});

	it('연속 오류 상한에 도달하면 중단·알림·연결 해제하고 watchdog을 해제한다', async () => {
		vi.useFakeTimers();
		const { handler } = makeTrackedHandler();
		const { mixer } = stubPlaybackContainer();
		const player = fullPlayer();
		player.consecutiveErrors = 2;
		handler.armWatchdog(player);
		expect(vi.getTimerCount()).toBe(1);

		await handler.handleTrackError(player, track('c-enc', 'id-c'), {
			exception: { severity: 'FAULT', message: 'boom', cause: '', causeStackTrace: '' },
			error: ''
		});

		expect(player.consecutiveErrors).toBe(3);
		expect(reportPlaybackEvent).toHaveBeenCalledWith('g-1', 'playback_abort', expect.anything(), {
			reason: 'max_consecutive_errors',
			consecutiveErrors: 3
		});
		expect(channelSend).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(channelSend.mock.calls[0][0])).toContain('연달아 재생하지 못해서');
		expect(player.transitionState.stopByCommand).toBe(true);
		expect(mixer.markUnmanaged).toHaveBeenCalledWith('g-1');
		expect(player.stopPlaying).toHaveBeenCalled();
		expect(player.disconnect).toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('TTS 클립 stuck은 알림·오류 누적 없이 조용히 이어 진행한다', async () => {
		const { handler } = makeTrackedHandler();
		const { mixer } = stubPlaybackContainer();
		const player = fullPlayer();
		handler.continueAfterTtsClip = vi.fn(async () => undefined);

		await handler.handleTrackStuck(player, ttsTrack('tts-enc', 'id-t'), {});

		expect(handler.continueAfterTtsClip).toHaveBeenCalledWith(player, expect.objectContaining({ encoded: 'tts-enc' }));
		expect(mixer.skip).not.toHaveBeenCalled();
		expect(player.consecutiveErrors).toBe(0);
		expect(reportPlaybackEvent).not.toHaveBeenCalled();
		expect(channelSend).not.toHaveBeenCalled();
	});
});

describe('handleQueueEnd', () => {
	beforeEach(() => {
		resetSpies();
		stubPlaybackContainer();
	});
	afterEach(afterEachCleanup);

	it('큐가 정말 끝나면 컨트롤러를 지우고 모두 재생 완료 안내를 보낸다', async () => {
		const { handler } = makeTrackedHandler();
		const { notifier, chatTts } = stubPlaybackContainer();
		const player = fullPlayer();

		await handler.handleQueueEnd(player, track('last-enc', 'id-l'), { reason: 'finished' });

		expect(publishPlayerEnded).toHaveBeenCalledWith(expect.anything(), player);
		expect(notifier.deleteController).toHaveBeenCalledWith(player);
		expect(channelSend).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(channelSend.mock.calls[0][0])).toContain('📥 대기열의 모든 곡을 재생했어요.');
		expect(chatTts.keepAliveForTts).toHaveBeenCalledWith(player);
	});

	it('stopByCommand로 끝나면 완료 안내를 보내지 않는다', async () => {
		const { handler } = makeTrackedHandler();
		const { notifier } = stubPlaybackContainer();
		const player = fullPlayer();
		player.transitionState.stopByCommand = true;

		await handler.handleQueueEnd(player, track('last-enc', 'id-l'), { reason: 'stopped' });

		expect(notifier.deleteController).toHaveBeenCalledWith(player);
		expect(channelSend).not.toHaveBeenCalled();
		expect(publishPlayerState).not.toHaveBeenCalled();
		expect(publishPlayerEnded).toHaveBeenCalledWith(expect.anything(), player);
	});

	it('예열 슬롯이 방금 소비되었으면 종료를 미루고 watchdog만 암한다', async () => {
		vi.useFakeTimers();
		const { handler } = makeTrackedHandler();
		const { notifier } = stubPlaybackContainer();
		const player = fullPlayer();
		player.transitionState.preloadConsumedAt = Date.now();

		await handler.handleQueueEnd(player, track('last-enc', 'id-l'), { reason: 'finished' });

		expect(notifier.deleteController).not.toHaveBeenCalled();
		expect(channelSend).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(1);
	});

	it('크로스페이드 진행 중에는 종료를 미루고 watchdog만 암한다', async () => {
		vi.useFakeTimers();
		const { handler } = makeTrackedHandler();
		const { notifier } = stubPlaybackContainer({ isOverlapActive: vi.fn(() => true) });
		const player = fullPlayer();

		await handler.handleQueueEnd(player, track('last-enc', 'id-l'), { reason: 'finished' });

		expect(notifier.deleteController).not.toHaveBeenCalled();
		expect(channelSend).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(1);
	});

	it('β 착시: 서버가 아직 재생 중이면 current를 복원하고 종료하지 않는다', async () => {
		vi.useFakeTimers();
		const { handler } = makeTrackedHandler();
		const { notifier } = stubPlaybackContainer();
		const player = fullPlayer();
		player.node.fetchPlayer = vi.fn(async () => ({ track: { encoded: 'srv-enc', info: { identifier: 'id-srv' } }, paused: false }));

		await handler.handleQueueEnd(player, track('old-enc', 'id-old'), { reason: 'finished' });

		expect(player.queue.current).toEqual(expect.objectContaining({ encoded: 'srv-enc' }));
		expect(player.transitionState.lastStartedEncoded).toBe('srv-enc');
		expect(player.playing).toBe(true);
		expect(notifier.deleteController).not.toHaveBeenCalled();
		expect(channelSend).not.toHaveBeenCalled();
		expect(playerNotifierUpdate).toHaveBeenCalledWith(player);
		expect(vi.getTimerCount()).toBe(1);
	});

	it('정지 명령으로 끝난 큐는 서버 응답이 남아 있어도 current를 되살리지 않는다', async () => {
		vi.useFakeTimers();
		const { handler } = makeTrackedHandler();
		const { notifier } = stubPlaybackContainer();
		const player = fullPlayer();
		player.transitionState.stopByCommand = true;
		player.node.fetchPlayer = vi.fn(async () => ({ track: { encoded: 'srv-enc', info: { identifier: 'id-srv' } }, paused: false }));

		await handler.handleQueueEnd(player, track('old-enc', 'id-old'), { reason: 'stopped' });

		expect(player.queue.current).toBeNull();
		expect(notifier.deleteController).toHaveBeenCalledWith(player);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('handlePlayerDestroy (타이머 정리)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		resetSpies();
		stubPlaybackContainer();
	});
	afterEach(afterEachCleanup);

	it('arm된 watchdog/reconcile/advance-pending 타이머를 모두 해제하고 길드 상태를 정리한다', async () => {
		const { handler } = makeTrackedHandler();
		const { mixer, chatTts } = stubPlaybackContainer();
		const player = fullPlayer();
		handler.armWatchdog(player);
		handler.queueAdvancer.setAdvancePending('g-1');
		handler.setLastStarted(player, track('a-enc', 'id-a'));
		expect(vi.getTimerCount()).toBe(3);

		await handler.handlePlayerDestroy(player);

		expect(vi.getTimerCount()).toBe(0);
		expect(mixer.markUnmanaged).toHaveBeenCalledWith('g-1');
		expect(chatTts.clearGuild).toHaveBeenCalledWith('g-1');
		expect(mixer.clearNext).toHaveBeenCalledWith(player);
		expect(clearPlayerStateTracker).toHaveBeenCalledWith(expect.anything(), 'g-1');
		expect(player.transitionState.lastStartedEncoded).toBeNull();
	});

	it('destroy 이후 시간이 지나도 복구·리커널 콜백이 발화하지 않는다', async () => {
		const { handler } = makeTrackedHandler();
		stubPlaybackContainer();
		const player = fullPlayer();
		handler.armWatchdog(player);
		handler.queueAdvancer.setAdvancePending('g-1');
		handler.setLastStarted(player, track('a-enc', 'id-a'));

		await handler.handlePlayerDestroy(player);
		await vi.advanceTimersByTimeAsync(60_000);

		expect(player.node.fetchPlayer).not.toHaveBeenCalled();
		expect(playerNotifierUpdate).not.toHaveBeenCalled();
	});
});

describe('cleanup()', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		resetSpies();
		stubPlaybackContainer();
	});
	afterEach(afterEachCleanup);

	it('등록한 리스너 6종을 해제하고 남은 타이머를 모두 지운다', () => {
		const { handler, manager } = makeTrackedHandler();
		const player = fullPlayer();
		handler.armWatchdog(player);
		handler.queueAdvancer.setAdvancePending('g-1');
		handler.setLastStarted(player, track('a-enc', 'id-a'));
		expect(vi.getTimerCount()).toBe(3);

		handler.cleanup();

		expect(vi.getTimerCount()).toBe(0);
		expect(manager.off).toHaveBeenCalledTimes(6);
		for (const event of ['trackStart', 'trackEnd', 'trackStuck', 'trackError', 'queueEnd', 'playerDestroy']) {
			expect(manager.off).toHaveBeenCalledWith(event, expect.any(Function));
		}
	});
});

describe('watchdog 복구 루프', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		resetSpies();
		stubPlaybackContainer();
	});
	afterEach(afterEachCleanup);

	it('전이 확인 타이머 만료 시 서버에 트랙이 없으면 current를 다시 재생한다', async () => {
		const { handler } = makeTrackedHandler();
		const { mixer } = stubPlaybackContainer();
		const player = fullPlayer();
		player.queue.current = track('c-enc', 'id-c');

		handler.armWatchdog(player);
		await vi.advanceTimersByTimeAsync(5_000);

		expect(mixer.markUnmanaged).toHaveBeenCalledWith('g-1');
		expect(mixer.clearNext).toHaveBeenCalledWith(player);
		expect(mixer.primeForPlay).toHaveBeenCalledWith(player);
		expect(player.play).toHaveBeenCalledWith({ noReplace: true });
	});

	it('서버에 mixer 무음 캐리어만 있으면 캐리어를 밀어내고 복구한다', async () => {
		const { handler } = makeTrackedHandler();
		const player = fullPlayer();
		player.queue.current = track('c-enc', 'id-c');
		player.node.fetchPlayer = vi.fn(async () => ({ track: null, paused: false, idleCarrier: true }));

		handler.armWatchdog(player);
		await vi.advanceTimersByTimeAsync(5_000);

		expect(player.play).toHaveBeenCalledWith({ noReplace: false });
	});

	it('정지 명령 뒤에 남은 타이머는 곡을 되살리지 않고 종료로 확정한다', async () => {
		const { handler } = makeTrackedHandler();
		const { mixer, notifier } = stubPlaybackContainer();
		const player = fullPlayer();
		player.queue.current = track('c-enc', 'id-c');
		player.transitionState.stopByCommand = true;
		player.node.fetchPlayer = vi.fn(async () => ({ track: { encoded: 'c-enc', info: { identifier: 'id-c' } }, paused: false }));

		handler.armWatchdog(player);
		await vi.advanceTimersByTimeAsync(60_000);

		expect(player.node.fetchPlayer).not.toHaveBeenCalled();
		expect(mixer.primeForPlay).not.toHaveBeenCalled();
		expect(player.play).not.toHaveBeenCalled();
		expect(notifier.deleteController).toHaveBeenCalledWith(player);
		expect(channelSend).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('복구할 곡이 없으면 종료로 확정한다', async () => {
		const { handler } = makeTrackedHandler();
		const { notifier } = stubPlaybackContainer();
		const player = fullPlayer();

		handler.armWatchdog(player);
		await vi.advanceTimersByTimeAsync(5_000);

		expect(publishPlayerEnded).toHaveBeenCalledWith(expect.anything(), player);
		expect(notifier.deleteController).toHaveBeenCalledWith(player);
		expect(channelSend).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(channelSend.mock.calls[0][0])).toContain('📥 대기열의 모든 곡을 재생했어요.');
	});
});
