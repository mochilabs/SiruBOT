import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlaylistPlayback, type PlaylistPlaybackContext } from './playlistPlayback.ts';

const mocks = vi.hoisted(() => ({
	audio: { getPlayer: vi.fn(), nodeManager: { leastUsedNodes: vi.fn() } },
	audioService: { getOrCreatePlayer: vi.fn(), connectPlayer: vi.fn(), enqueueTrack: vi.fn(), ensurePlayback: vi.fn() },
	search: vi.fn(),
	live: { current: false },
	assertSafe: vi.fn()
}));
vi.mock('./queryGuard.ts', () => ({ assertSafeMusicUrlTargets: mocks.assertSafe }));
const playlistPlayback = createPlaylistPlayback({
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
	it('내부 주소로 풀리는 저장된 곡은 음악 서버에 넘기지 않아요', async () => {
		mocks.assertSafe.mockRejectedValue(new Error('blocked'));
		await expect(playSavedTracks(context(), tracks)).rejects.toThrow('아무 곡도 추가하지 않았어요');
		expect(mocks.search).not.toHaveBeenCalled();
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
	it('일시정지 중에 목록을 추가하면 이어서 재생해요', async () => {
		const player = { paused: true };
		mocks.audioService.getOrCreatePlayer.mockResolvedValue(player);
		await expect(playSavedTracks(context(), tracks)).resolves.not.toContain('일시정지');
		expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
		expect(mocks.audioService.ensurePlayback).toHaveBeenCalledWith(player);
	});
	it('추가 후 재생 실패는 중복 추가 대신 재개로 안내해요', async () => {
		mocks.audioService.ensurePlayback.mockRejectedValue(new Error('offline'));
		await expect(playSavedTracks(context(), tracks)).resolves.toContain('곡은 대기열에 있으니');
		expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
	});
	it('audio가 아직 없을 때 만들어도 호출 시점에 audio를 읽어요', async () => {
		let lateAudio: typeof mocks.audio | undefined;
		const lazy = createPlaylistPlayback({
			audioService: mocks.audioService as never,
			getAudio: () => lateAudio as never
		});
		lateAudio = mocks.audio;
		mocks.audio.getPlayer.mockReturnValue(undefined);
		await expect(lazy.playSavedTracks(context(), tracks)).resolves.toContain('1곡 중 1곡');
		expect(mocks.audioService.enqueueTrack).toHaveBeenCalledOnce();
	});
	const fresh = () => createPlaylistPlayback({ audioService: mocks.audioService as never, getAudio: () => mocks.audio as never });
	it('검색 중에 종료가 시작되면 플레이어를 만들지 않아요', async () => {
		const playback = fresh();
		mocks.search.mockImplementation(async () => {
			await playback.stop();
			return { tracks: [{}] };
		});
		await expect(playback.playSavedTracks(context(), tracks)).rejects.toThrow('다시 시작');
		expect(mocks.audioService.getOrCreatePlayer).not.toHaveBeenCalled();
	});
	it('stop()은 대기열에 넣는 중인 작업을 기다려요', async () => {
		const playback = fresh();
		let release!: () => void;
		mocks.audioService.enqueueTrack.mockImplementation(() => new Promise<void>((resolve) => (release = resolve)));
		const playing = playback.playSavedTracks(context(), tracks);
		await vi.waitFor(() => expect(mocks.audioService.enqueueTrack).toHaveBeenCalled());
		let stopped = false;
		const stopping = playback.stop().then(() => (stopped = true));
		await new Promise((resolve) => setImmediate(resolve));
		expect(stopped).toBe(false);
		release();
		await Promise.all([stopping, playing]);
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
