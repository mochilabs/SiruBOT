import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlaylistPlayback, type PlaylistPlaybackContext } from './playlistPlayback.ts';
vi.mock('../../../services/guildSettings/channels.ts', () => mocks.guildChannels);

const mocks = vi.hoisted(() => ({
	audio: { getPlayer: vi.fn(), nodeManager: { leastUsedNodes: vi.fn() } },
	guildService: {},
	guildChannels: { getDefaultTextChannel: vi.fn() },
	audioService: { getOrCreatePlayer: vi.fn(), connectPlayer: vi.fn(), enqueueTrack: vi.fn(), ensurePlayback: vi.fn() },
	search: vi.fn(),
	live: { current: false }
}));
const playlistPlayback = createPlaylistPlayback({
	guildService: mocks.guildService as never,
	audioService: mocks.audioService as never,
	getAudio: () => mocks.audio as never
});
const { playSavedTracks } = playlistPlayback;
const tracks = [{ track: { title: '곡', url: 'https://example.com/song', source: 'youtube' } }];
const context = () =>
	({
		guildId: 'guild',
		channelId: 'text',
		member: { voice: { channelId: 'voice', deaf: false } },
		user: { id: 'user' }
	}) as unknown as PlaylistPlaybackContext;

describe('저장한 목록 재생', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.audio.nodeManager.leastUsedNodes.mockReturnValue([{ search: mocks.search }]);
		mocks.audioService.getOrCreatePlayer.mockResolvedValue({ paused: false });
		mocks.search.mockResolvedValue({ tracks: [{ info: { title: '곡' } }] });
	});
	it('다른 음성 채널의 재생에는 곡을 추가하지 않아요', async () => {
		mocks.audio.getPlayer.mockReturnValue({ voiceChannelId: 'other' });
		await expect(playSavedTracks(context(), tracks)).rejects.toThrow('같은 음성 채널');
		expect(mocks.search).not.toHaveBeenCalled();
		expect(mocks.audioService.enqueueTrack).not.toHaveBeenCalled();
	});
	it('전부 검색 실패하면 플레이어를 만들거나 성공 안내를 하지 않아요', async () => {
		mocks.search.mockResolvedValue({ tracks: [] });
		await expect(playSavedTracks(context(), tracks)).rejects.toThrow('아무 곡도 추가하지 않았어요');
		expect(mocks.audioService.getOrCreatePlayer).not.toHaveBeenCalled();
	});
	it('검색 중 음성 채널이 바뀌면 이전 채널에 연결하지 않아요', async () => {
		const input = context();
		mocks.search.mockImplementation(async () => {
			Object.assign(input.member.voice, { channelId: 'moved' });
			return { tracks: [{}] };
		});
		await expect(playSavedTracks(input, tracks)).rejects.toThrow('음성 채널이 바뀌었어요');
		expect(mocks.audioService.connectPlayer).not.toHaveBeenCalled();
	});
	it('일시정지는 유지하면서 곡을 추가해요', async () => {
		mocks.audioService.getOrCreatePlayer.mockResolvedValue({ paused: true });
		await expect(playSavedTracks(context(), tracks)).resolves.toContain('일시정지 상태를 유지');
		expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
		expect(mocks.audioService.ensurePlayback).not.toHaveBeenCalled();
	});
	it('추가 후 재생 실패는 중복 추가 대신 재개로 안내해요', async () => {
		mocks.audioService.ensurePlayback.mockRejectedValue(new Error('offline'));
		await expect(playSavedTracks(context(), tracks)).resolves.toContain('곡은 이미 추가');
		expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
	});
	it('audio가 아직 없을 때 만들어도 호출 시점에 audio를 읽어요', async () => {
		let lateAudio: typeof mocks.audio | undefined;
		const lazy = createPlaylistPlayback({
			guildService: mocks.guildService as never,
			audioService: mocks.audioService as never,
			getAudio: () => lateAudio as never
		});
		lateAudio = mocks.audio;
		mocks.audio.getPlayer.mockReturnValue(undefined);
		await expect(lazy.playSavedTracks(context(), tracks)).resolves.toContain('1곡 중 1곡');
		expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
	});
	describe('progressive', () => {
		const many = Array.from({ length: 12 }, (_, i) => ({ track: { title: `곡${i}`, url: `https://example.com/${i}`, source: 'youtube' } }));
		const livePlayer = { paused: false, voiceChannelId: 'voice', queue: { current: {} as object | null, tracks: [] as object[] } };
		beforeEach(() => {
			mocks.audioService.getOrCreatePlayer.mockResolvedValue(livePlayer);
			mocks.audio.getPlayer.mockImplementation((guildId: string) => (guildId === 'guild' && mocks.live.current ? livePlayer : undefined));
			mocks.live.current = false;
			livePlayer.queue.current = {};
		});

		it('첫 5곡만 먼저 넣고 나머지는 5곡씩 뒤에서 이어 붙여요', async () => {
			mocks.live.current = true;
			const outcome = await playlistPlayback.playSavedTracksProgressive(context(), many);
			expect(outcome.total).toBe(12);
			expect(mocks.audioService.enqueueTrack.mock.calls[0]![1]).toHaveLength(5);
			await vi.waitFor(() => expect(mocks.audioService.enqueueTrack).toHaveBeenCalledTimes(3));
			expect(mocks.audioService.enqueueTrack.mock.calls.map((call) => call[1].length)).toEqual([5, 5, 2]);
			await vi.waitFor(() => expect(playlistPlayback.isLoading('guild')).toBe(false));
		});

		it('플레이어가 사라지면 남은 곡을 더 넣지 않아요', async () => {
			mocks.live.current = false;
			await playlistPlayback.playSavedTracksProgressive(context(), many);
			await vi.waitFor(() => expect(playlistPlayback.isLoading('guild')).toBe(false));
			expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
		});

		it('대기열이 비고 재생이 멈추면 남은 곡을 더 넣지 않아요', async () => {
			mocks.live.current = true;
			mocks.audioService.enqueueTrack.mockImplementationOnce(async () => {
				livePlayer.queue.current = null;
			});
			await playlistPlayback.playSavedTracksProgressive(context(), many);
			await vi.waitFor(() => expect(playlistPlayback.isLoading('guild')).toBe(false));
			expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
		});

		it('첫 묶음이 전부 실패하면 이어 붙이기를 시작하지 않아요', async () => {
			mocks.search.mockResolvedValue({ tracks: [] });
			await expect(playlistPlayback.playSavedTracksProgressive(context(), many)).rejects.toThrow('아무 곡도 추가하지 않았어요');
			expect(playlistPlayback.isLoading('guild')).toBe(false);
		});
	});
});
