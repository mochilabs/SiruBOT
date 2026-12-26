import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from 'lavalink-client';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { fetchSponsorBlockSegments } from '../../../services/dataApiClient.ts';
import { SponsorBlockService } from './sponsorBlockService.ts';

const getMixerSettings = vi.fn().mockResolvedValue({ crossfadeEnabled: true, automixEnabled: false, crossfadeMs: 5000 });

const logger = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
const guildService = { getGuild: vi.fn() };
const mixerService = {
	isOverlapActive: vi.fn().mockReturnValue(false),
	prepareNextAnalysis: vi.fn(async () => undefined),
	invalidate: vi.fn(async () => undefined)
};
const lavalink = { mixerService, sponsorBlockService: { prefetch: vi.fn(), queueChanged: vi.fn() } } as never;
const makeService = () =>
	new SponsorBlockService({
		logger,
		guildService: guildService as never,
		getMixerSettings,
		getClient: () => ({ channels: { cache: new Map() } }) as never,
		getMixerService: () => mixerService as never,
		messages: { skipNotice: vi.fn(() => ({ components: [] })) },
		lavalink,
		armNextTrack: vi.fn(async () => undefined)
	});

vi.mock('../../../services/dataApiClient.ts', () => ({ fetchSponsorBlockSegments: vi.fn() }));

function track(id: string = 'dQw4w9WgXcQ'): Track {
	return { encoded: `encoded-${id}`, info: { sourceName: 'youtube', identifier: id, duration: 60000, isSeekable: true, isStream: false } } as Track;
}

function player(current: Track): CustomPlayer {
	const result = {
		guildId: 'guild',
		playing: true,
		paused: false,
		position: 0,
		queue: { current, tracks: [track('abcdefghijk')], previous: [] },
		repeatMode: 'off',
		seek: vi.fn(async (ms: number) => {
			result.position = ms;
		})
	};
	return result as unknown as CustomPlayer;
}

beforeEach(() => {
	vi.mocked(fetchSponsorBlockSegments).mockReset();
	guildService.getGuild.mockResolvedValue({ sponsorBlockSegments: ['intro', 'sponsor', 'outro'] } as never);
});
afterEach(() => vi.useRealTimers());

describe('BOT SponsorBlock ownership', () => {
	it('sends the end of contiguous selected intro segments as incoming start', async () => {
		vi.mocked(fetchSponsorBlockSegments).mockResolvedValue([
			{ category: 'intro', startMs: 0, endMs: 12000 },
			{ category: 'sponsor', startMs: 12000, endMs: 16000 },
			{ category: 'sponsor', startMs: 30000, endMs: 35000 }
		]);
		const service = makeService();
		await expect(service.incomingStartPositionMs(player(track()), track())).resolves.toBe(16000);
	});

	it('does not seek across an outgoing crossfade boundary', async () => {
		vi.mocked(fetchSponsorBlockSegments).mockResolvedValue([{ category: 'outro', startMs: 54000, endMs: 59000 }]);
		const service = makeService();
		const current = track();
		const playing = player(current);
		Object.assign(playing, { position: 55000 });
		service.startTrack(playing, current);
		await vi.waitFor(() => expect(fetchSponsorBlockSegments).toHaveBeenCalled());
		await Promise.resolve();
		expect(playing.seek).not.toHaveBeenCalled();
		playing.queue.tracks.splice(0);
		service.tick(playing);
		await vi.waitFor(() => expect(playing.seek).toHaveBeenCalledWith(59000));
		service.stop(playing);
	});

	it('offers an outro start as mixer end only while there is enough fade time', async () => {
		vi.mocked(fetchSponsorBlockSegments).mockResolvedValue([{ category: 'outro', startMs: 54000, endMs: 60000 }]);
		const service = makeService();
		const current = track();
		const playing = player(current);
		Object.assign(playing, { position: 45000 });
		service.startTrack(playing, current);
		await vi.waitFor(() => expect(service.outgoingEndPositionMs(playing)).toBe(54000));
		Object.assign(playing, { position: 50000 });
		expect(service.outgoingEndPositionMs(playing)).toBeUndefined();
		service.stop(playing);
	});

	it('does not repeat an intro skip the mixer already applied, but still skips later segments', async () => {
		vi.mocked(fetchSponsorBlockSegments).mockResolvedValue([
			{ category: 'intro', startMs: 0, endMs: 15000 },
			{ category: 'sponsor', startMs: 20000, endMs: 25000 }
		]);
		const service = makeService();
		const current = track();
		const playing = player(current);
		playing.queue.tracks.splice(0);
		service.startTrack(playing, current, 15000);
		await vi.waitFor(() => expect(fetchSponsorBlockSegments).toHaveBeenCalled());
		await Promise.resolve();
		expect(playing.seek).not.toHaveBeenCalled();
		Object.assign(playing, { position: 20000 });
		service.tick(playing);
		await vi.waitFor(() => expect(playing.seek).toHaveBeenCalledWith(25000));
		expect(playing.seek).toHaveBeenCalledTimes(1);
		service.stop(playing);
	});

	it('discards a lookup completed after the player changes tracks', async () => {
		const pending = Promise.withResolvers<Awaited<ReturnType<typeof fetchSponsorBlockSegments>>>();
		vi.mocked(fetchSponsorBlockSegments).mockReturnValue(pending.promise);
		const service = makeService();
		const current = track();
		const playing = player(current);
		service.startTrack(playing, current);
		service.startTrack(playing, null);
		pending.resolve([{ category: 'intro', startMs: 0, endMs: 10000 }]);
		await Promise.resolve();
		await Promise.resolve();
		expect(playing.seek).not.toHaveBeenCalled();
	});

	it('can be constructed before the mixer exists and reads it when queue changes are checked', async () => {
		let lateMixer: typeof mixerService | undefined;
		const lazy = new SponsorBlockService({
			logger,
			guildService: guildService as never,
			getMixerSettings,
			getClient: () => ({ channels: { cache: new Map() } }) as never,
			getMixerService: () => lateMixer as never,
			messages: { skipNotice: vi.fn(() => ({ components: [] })) },
			lavalink,
			armNextTrack: vi.fn(async () => undefined)
		});
		lateMixer = mixerService;
		vi.mocked(fetchSponsorBlockSegments).mockResolvedValue([{ category: 'sponsor', startMs: 0, endMs: 5000 }]);
		const current = track();
		const playing = player(current);
		lazy.startTrack(playing, current);
		await vi.waitFor(() => expect(playing.seek).toHaveBeenCalledWith(5000));
		expect(mixerService.isOverlapActive).toHaveBeenCalledWith('guild');
		lazy.stop(playing);
	});

	it('refreshSettings updates crossfadeMs and re-arms the mixer when intro/outro categories change', async () => {
		vi.mocked(fetchSponsorBlockSegments).mockResolvedValue([{ category: 'outro', startMs: 54000, endMs: 60000 }]);
		guildService.getGuild.mockResolvedValueOnce({ sponsorBlockSegments: [] } as never);
		getMixerSettings.mockResolvedValueOnce({ crossfadeEnabled: true, automixEnabled: false, crossfadeMs: 10000 });
		const service = makeService();
		const current = track();
		const playing = Object.assign(player(current), {
			position: 48000,
			currentEpoch: 1,
			mixerRuntime: { pending: new Map(), lastTargetUid: null, invalidateTimer: null }
		}) as unknown as CustomPlayer;
		service.startTrack(playing, current);
		await vi.waitFor(() => expect(fetchSponsorBlockSegments).toHaveBeenCalled());
		await Promise.resolve();
		expect(service.outgoingEndPositionMs(playing)).toBeUndefined();

		guildService.getGuild.mockResolvedValueOnce({ sponsorBlockSegments: ['outro'] } as never);
		getMixerSettings.mockResolvedValueOnce({ crossfadeEnabled: true, automixEnabled: false, crossfadeMs: 2000 });
		await service.refreshSettings(playing);

		expect(service.outgoingEndPositionMs(playing)).toBe(54000);
		expect(playing.currentEpoch).toBeGreaterThan(1);
		service.stop(playing);
	});
});
