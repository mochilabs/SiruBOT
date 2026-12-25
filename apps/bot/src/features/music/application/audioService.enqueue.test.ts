import { describe, expect, it, vi } from 'vitest';
import { AudioService } from './audioService.ts';
import { RELATED_TRACK_REQUESTER_ID } from '../lavalink/requester.ts';

const track = (id: string, requesterId = 'user-1') =>
	({
		encoded: `enc-${id}`,
		info: { identifier: id, title: id, isStream: false },
		requester: { id: requesterId, username: requesterId === RELATED_TRACK_REQUESTER_ID ? null : 'user' }
	}) as never;

describe('AudioService.enqueueTrack — armed related track eviction', () => {
	it('추천곡이 큐 헤드(tracks[0])에 arm되어 있을 때 유저 곡을 추가하면 추천곡을 제거하고 강제로 재예열(invalidate)한다', async () => {
		const preloadUpcoming = vi.fn(async () => undefined);
		const sendOverride = vi.fn(async () => undefined);
		const tracks: unknown[] = [track('rec-1', RELATED_TRACK_REQUESTER_ID)];
		const requesters = { remember: vi.fn() };
		const player = {
			guildId: 'g-1',
			playing: true,
			paused: false,
			requesters,
			transitionState: {},
			queue: {
				current: track('current'),
				tracks,
				previous: [],
				add: vi.fn(async (item: unknown) => {
					if (Array.isArray(item)) tracks.push(...item);
					else tracks.push(item);
				}),
				splice: vi.fn(async (start: number, count: number) => tracks.splice(start, count))
			}
		} as never;

		const service = new AudioService({
			logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
			guildService: {} as never,
			getAudio: () => ({}) as never,
			getClient: () => ({}) as never,
			getMixerService: () =>
				({
					getOverlapTrackIdentifier: () => null,
					isOverlapActive: () => false,
					preloadUpcoming,
					primeForPlay: vi.fn(async () => undefined),
					sendOverride
				}) as never,
			lavalink: { logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } } as never
		});

		const userTrack = track('user-song');
		await service.enqueueTrack(player, userTrack);

		expect(tracks).toEqual([userTrack]);
		expect(requesters.remember).toHaveBeenCalledExactlyOnceWith(userTrack);
		expect(preloadUpcoming).toHaveBeenCalledWith(player, { force: true });
	});

	it('재생 중인데 playing 플래그가 false로 남아 있어도 추천곡을 걷어내면 믹서 슬롯을 invalidate한다', async () => {
		const preloadUpcoming = vi.fn(async () => undefined);
		const tracks: unknown[] = [track('rec-1', RELATED_TRACK_REQUESTER_ID)];
		// 노드 재연결 뒤 lavalink-client가 playing을 false로 내려 두면 current는 남아 있어도 playing은 false다.
		const player = {
			guildId: 'g-1',
			playing: false,
			paused: false,
			transitionState: {},
			queue: {
				current: track('current'),
				tracks,
				previous: [],
				add: vi.fn(async (item: unknown) => {
					tracks.push(item);
				}),
				splice: vi.fn(async (start: number, count: number) => tracks.splice(start, count))
			}
		} as never;

		const service = new AudioService({
			logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
			guildService: {} as never,
			getAudio: () => ({}) as never,
			getClient: () => ({}) as never,
			getMixerService: () =>
				({
					getOverlapTrackIdentifier: () => null,
					isOverlapActive: () => false,
					preloadUpcoming,
					primeForPlay: vi.fn(async () => undefined)
				}) as never,
			lavalink: { logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } } as never
		});

		const userTrack = track('user-song');
		await service.enqueueTrack(player, userTrack);

		expect(tracks).toEqual([userTrack]);
		expect(preloadUpcoming).toHaveBeenCalledWith(player, { force: true });
	});

	it('추천곡으로 크로스페이드 전환 중 유저 곡을 추가하면 추천곡을 버리고 유저 곡으로 즉시 override한다', async () => {
		const preloadUpcoming = vi.fn(async () => undefined);
		const override = vi.fn(async () => ({ duplicate: true }));
		const tracks: unknown[] = [track('rec-1', RELATED_TRACK_REQUESTER_ID)];
		const currentTrack = track('current');
		const player = {
			guildId: 'g-2',
			playing: true,
			paused: false,
			currentEpoch: 1,
			transitionState: { preloadConsumedAt: Date.now() },
			mixerRuntime: { pending: new Map(), lastTargetUid: null, invalidateTimer: null },
			queue: {
				current: currentTrack,
				tracks,
				previous: [],
				add: vi.fn(async (item: unknown) => {
					if (Array.isArray(item)) tracks.push(...item);
					else tracks.push(item);
				}),
				splice: vi.fn(async (start: number, count: number) => tracks.splice(start, count))
			}
		} as never;

		const service = new AudioService({
			logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
			guildService: {} as never,
			getAudio: () => ({}) as never,
			getClient: () => ({}) as never,
			getMixerService: () =>
				({
					getOverlapTrackIdentifier: () => 'rec-1',
					isOverlapActive: () => true,
					preloadUpcoming,
					primeForPlay: vi.fn(async () => undefined),
					override
				}) as never,
			lavalink: {
				logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() },
				mixerService: {
					prepareNextAnalysis: vi.fn(async () => undefined),
					override
				},
				sponsorBlockService: {
					prefetch: vi.fn(),
					queueChanged: vi.fn()
				},
				playerNotifier: {
					updateController: vi.fn()
				}
			} as never
		});

		const userTrack = track('user-song');
		await service.enqueueTrack(player, userTrack);

		expect(tracks).toEqual([]);
		expect((player as { queue: { current: unknown } }).queue.current).toBe(userTrack);
		expect(override).toHaveBeenCalledWith(player, { epoch: 2, action: 'PLAY_NOW', encodedTrack: 'enc-user-song' }, expect.any(String));
	});
});
