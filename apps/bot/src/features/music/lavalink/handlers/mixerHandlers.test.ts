import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from 'lavalink-client';
import { handleMixerAdvanced, handleMixerNeedNext, shouldPreserveTransition } from './mixerHandlers.ts';

const { container } = vi.hoisted(() => ({
	container: {
		logger: { trace: vi.fn(), debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
		mixerService: {
			arm: vi.fn(async () => undefined),
			supportsOutgoingEnd: vi.fn(async () => false),
			supportsIncomingStart: vi.fn(async () => true),
			prepareNextAnalysis: vi.fn(async () => undefined)
		},
		playerNotifier: { updateController: vi.fn() },
		sponsorBlockService: {
			prefetch: vi.fn(),
			queueChanged: vi.fn(),
			outgoingEndPositionMs: vi.fn(() => undefined),
			incomingStartPositionMs: vi.fn(async (): Promise<number | undefined> => undefined)
		},
		guildService: {},
		guildMixer: {
			getMixerSettings: vi.fn(async () => ({
				silenceSkip: false,
				crossfadeEnabled: false,
				automixEnabled: true
			}))
		}
	}
}));

vi.mock('../../../../services/guildSettings/mixer.ts', async (orig) => ({ ...(await orig()), ...container.guildMixer }));
function createTrack(overrides: Partial<Track> = {}): Track {
	return {
		encoded: 'enc',
		info: {
			identifier: 'id',
			title: 'Title',
			author: 'Author',
			length: 180000,
			isSeekable: true,
			isStream: false,
			uri: 'https://example.com',
			artworkUrl: null,
			sourceName: 'youtube'
		},
		userData: {},
		...overrides
	} as unknown as Track;
}

describe('shouldPreserveTransition', () => {
	it('returns false when either track is missing', () => {
		expect(shouldPreserveTransition(null, null)).toBe(false);
		expect(shouldPreserveTransition(createTrack(), null)).toBe(false);
		expect(shouldPreserveTransition(null, createTrack())).toBe(false);
	});

	it('returns true when next track explicitly requests preserveTransition in userData', () => {
		const current = createTrack();
		const next = createTrack({ userData: { preserveTransition: 'true' } });
		expect(shouldPreserveTransition(current, next)).toBe(true);
	});

	it('returns true when both tracks share the same album via pluginInfo', () => {
		const current = createTrack({
			pluginInfo: { albumName: 'Dark Side of the Moon' }
		} as unknown as Partial<Track>);
		const next = createTrack({
			pluginInfo: { albumName: 'Dark Side of the Moon' }
		} as unknown as Partial<Track>);
		expect(shouldPreserveTransition(current, next)).toBe(true);
	});

	it('returns true when both tracks share the same album via userData.album', () => {
		const current = createTrack({ userData: { album: 'Abbey Road' } });
		const next = createTrack({ userData: { album: 'Abbey Road' } });
		expect(shouldPreserveTransition(current, next)).toBe(true);
	});

	it('returns false when tracks have different albums', () => {
		const current = createTrack({ userData: { album: 'Album A' } });
		const next = createTrack({ userData: { album: 'Album B' } });
		expect(shouldPreserveTransition(current, next)).toBe(false);
	});

	it('returns false when neither track has album metadata and no explicit flag', () => {
		const current = createTrack();
		const next = createTrack();
		expect(shouldPreserveTransition(current, next)).toBe(false);
	});
});

describe('handleMixerNeedNext with 자동 믹스 (gapless=false)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(container.guildMixer.getMixerSettings).mockResolvedValue({
			silenceSkip: false,
			crossfadeEnabled: false,
			automixEnabled: true
		});
	});

	it('gapless=false, automix=true이고 큐에 다음 곡이 있을 때 비어있지 않게 arm한다', async () => {
		const current = createTrack({
			encoded: 'enc-current',
			info: {
				identifier: 'id-current',
				title: 'Current',
				author: 'Author',
				duration: 180000,
				isSeekable: true,
				isStream: false,
				uri: 'https://example.com',
				artworkUrl: null,
				sourceName: 'youtube'
			} as never
		});
		const next = createTrack({
			encoded: 'enc-next',
			info: {
				identifier: 'id-next',
				title: 'Next',
				author: 'Author',
				duration: 180000,
				isSeekable: true,
				isStream: false,
				uri: 'https://example.com',
				artworkUrl: null,
				sourceName: 'youtube'
			} as never
		});
		const player = {
			guildId: 'g-mixer-handler',
			playing: true,
			currentEpoch: 1,
			mixerRuntime: {
				pending: new Map(),
				lastTargetUid: null,
				invalidateTimer: null
			},
			queue: {
				current,
				tracks: [next]
			}
		};

		await handleMixerNeedNext(container as never, player as never, {
			remainingMs: 2000,
			currentTrackEncoded: current.encoded!
		});

		expect(container.mixerService.arm).toHaveBeenCalledWith(
			player,
			expect.objectContaining({
				isEmpty: false,
				encodedTrack: next.encoded
			}),
			expect.any(String)
		);
	});
});

describe('handleMixerNeedNext SponsorBlock incoming start', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(container.guildMixer.getMixerSettings).mockResolvedValue({
			silenceSkip: false,
			crossfadeEnabled: true,
			automixEnabled: false
		});
	});

	function armablePlayer(armedStart: { encoded: string; startMs: number } | null = null) {
		return {
			guildId: 'g-sponsorblock-arm',
			playing: true,
			currentEpoch: 1,
			mixerRuntime: { pending: new Map(), lastTargetUid: null, invalidateTimer: null, armedStart },
			queue: { current: createTrack({ encoded: 'enc-current' }), tracks: [createTrack({ encoded: 'enc-next' })] }
		};
	}

	it('remembers the start position the mixer was armed with', async () => {
		container.sponsorBlockService.incomingStartPositionMs.mockResolvedValue(15000);
		const player = armablePlayer();

		await handleMixerNeedNext(container as never, player as never, { remainingMs: 5000, currentTrackEncoded: 'enc-current' });

		expect(container.mixerService.arm).toHaveBeenCalledWith(player, expect.objectContaining({ startPositionMs: 15000 }), expect.any(String));
		expect(player.mixerRuntime.armedStart).toEqual({ encoded: 'enc-next', startMs: 15000 });
	});

	it('records the start position before the arm call, since TrackStart can beat the HTTP reply', async () => {
		container.sponsorBlockService.incomingStartPositionMs.mockResolvedValue(15000);
		const player = armablePlayer();
		let seenDuringArm: unknown;
		container.mixerService.arm.mockImplementationOnce(async () => {
			seenDuringArm = player.mixerRuntime.armedStart;
			return undefined;
		});

		await handleMixerNeedNext(container as never, player as never, { remainingMs: 5000, currentTrackEncoded: 'enc-current' });

		expect(seenDuringArm).toEqual({ encoded: 'enc-next', startMs: 15000 });
	});

	it('forgets the start position when the arm fails', async () => {
		container.sponsorBlockService.incomingStartPositionMs.mockResolvedValue(15000);
		container.mixerService.arm.mockRejectedValueOnce(new Error('boom'));
		const player = armablePlayer();

		await handleMixerNeedNext(container as never, player as never, { remainingMs: 5000, currentTrackEncoded: 'enc-current' });

		expect(player.mixerRuntime.armedStart).toBeNull();
	});

	it('drops an older start position when the track is re-armed from 0', async () => {
		container.sponsorBlockService.incomingStartPositionMs.mockResolvedValue(undefined);
		const player = armablePlayer({ encoded: 'enc-next', startMs: 15000 });

		await handleMixerNeedNext(container as never, player as never, { remainingMs: 5000, currentTrackEncoded: 'enc-current' });

		expect(player.mixerRuntime.armedStart).toBeNull();
	});
});

describe('handleMixerAdvanced stale recovery', () => {
	it('commits the stale-armed track the server advanced to, keeping the reordered head queued', async () => {
		const current = createTrack({ encoded: 'enc-current', info: { identifier: 'id-current' } as never });
		const reordered = createTrack({ encoded: 'enc-b', info: { identifier: 'id-b' } as never });
		const staleArmed = createTrack({ encoded: 'enc-a', info: { identifier: 'id-a' } as never });
		const player = {
			guildId: 'g-stale-advance',
			playing: true,
			repeatMode: 'off',
			currentEpoch: 3,
			transitionState: { confirmedNowPlaying: current },
			mixerRuntime: { pending: new Map(), transitionSeq: 0, lastTargetUid: null, invalidateTimer: null, armedStart: null },
			node: { fetchPlayer: vi.fn(async () => ({ track: { encoded: 'enc-a', info: { identifier: 'id-a' } } })) },
			queue: { current, tracks: [reordered, staleArmed], previous: [] }
		};

		await handleMixerAdvanced(container as never, player as never, { epoch: 2, encodedTrack: 'enc-a', handoffType: 'crossfade' });

		expect(player.queue.current).toBe(staleArmed);
		expect(player.queue.tracks).toEqual([reordered]);
		expect(player.queue.previous).toEqual([current]);
	});
});

describe('영상을 아직 안 찾은 차트 곡', () => {
	const pending = () => ({ info: { title: '노래', author: '가수' }, userData: { pending: 'chart', uid: 'uid-next' } }) as unknown as Track;
	const makePlayer = (next: Track) => ({
		guildId: 'g-pending',
		playing: true,
		currentEpoch: 1,
		mixerRuntime: { pending: new Map(), lastTargetUid: null, invalidateTimer: null },
		queue: { current: createTrack({ encoded: 'enc-current' }), tracks: [next] }
	});
	const needNext = (player: unknown, prepareNext: () => Promise<void>) =>
		handleMixerNeedNext({ ...container, chartTracks: { prepareNext } } as never, player as never, {
			remainingMs: 5000,
			currentTrackEncoded: 'enc-current'
		});
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('아밍하기 직전에 영상을 찾아서 아밍해요', async () => {
		const next = pending();
		const player = makePlayer(next);
		await needNext(player, async () => void Object.assign(next, { encoded: 'enc-found' }));
		expect(container.mixerService.arm).toHaveBeenCalledWith(
			player,
			expect.objectContaining({ isEmpty: false, encodedTrack: 'enc-found' }),
			expect.any(String)
		);
	});

	it('검색이 막혀 영상이 없으면 아밍하지 않아요', async () => {
		await needNext(makePlayer(pending()), async () => undefined);
		expect(container.mixerService.arm).not.toHaveBeenCalled();
	});
});
