import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';
import type { AiToolContext } from './types.ts';
import { parseTimeToMs } from '../../../music/discord/utils/timeParse.ts';
import { nowPlayingTrack } from '../../../music/lavalink/player/nowPlaying.ts';
import { isSameTrack } from '../../../music/lavalink/handlers/playbackWatchdog.ts';

const {
	getPlayer,
	reapplyMixerFilter,
	filters,
	enqueueTrack,
	skip,
	getOrCreatePlayer,
	connectPlayer,
	ensurePlayback,
	search,
	music,
	queueControl,
	actor
} = vi.hoisted(() => ({
	queueControl: { shuffle: vi.fn(), remove: vi.fn(), move: vi.fn() },
	music: {
		skipNow: vi.fn(),
		previous: vi.fn(),
		seek: vi.fn(),
		pause: vi.fn(),
		resume: vi.fn(),
		setVolume: vi.fn(),
		setRepeat: vi.fn(),
		stop: vi.fn()
	},
	actor: {
		guildId: 'g1',
		userId: 'u1',
		voiceChannelId: 'v1',
		isAdministrator: false,
		canManageGuild: false,
		roleIds: new Set<string>(),
		humansInVoiceChannel: 1
	},
	getPlayer: vi.fn(),
	reapplyMixerFilter: vi.fn(),
	filters: {
		getState: vi.fn(),
		toggle: vi.fn(),
		reset: vi.fn(),
		applyBuiltinEqPreset: vi.fn(),
		applyUserEqPreset: vi.fn(),
		listUserEqPresets: vi.fn()
	},
	enqueueTrack: vi.fn(),
	skip: vi.fn(),
	getOrCreatePlayer: vi.fn(),
	connectPlayer: vi.fn(),
	ensurePlayback: vi.fn(),
	search: vi.fn()
}));

const musicPlay = createMusicPlay({
	access: { getBotVoiceChannelId: () => null, getDjRoleId: async () => null },
	getOrCreatePlayer: (guildId, voiceChannelId, textChannelId, options) =>
		getOrCreatePlayer(guildId, voiceChannelId, textChannelId, options) as Promise<never>,
	searchWithoutPlayer: (query, platform, requester) => search(query, platform, requester),
	connect: (player) => connectPlayer(player),
	enqueue: (player, tracks) => enqueueTrack(player, tracks),
	ensurePlayback: (player) => ensurePlayback(player)
});

const musicPort = {
	actorFromMember: () => actor,
	checkManageGuild: vi.fn(),
	nowPlayingTrack,
	isSameTrack,
	queueRelatedUpfront: vi.fn(),
	parseTimeToMs
} as never;

const deps = {
	musicPort,
	db: {} as never,
	settings: {} as never,
	audioService: { enqueueTrack, getOrCreatePlayer, connectPlayer, ensurePlayback, search } as never,
	mixerService: { reapplyMixerFilter, skip } as never,
	playlistService: {} as never,
	getMusic: () => music as never,
	getQueueControl: () => queueControl as never,
	getFilters: () => filters as never,
	getMusicPlay: () => musicPlay as never,
	getAudio: () => ({ getPlayer }) as never
};
vi.mock('../../../../services/dataApiClient.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../../services/dataApiClient.ts')>()),
	searchLyrics: vi.fn(),
	searchLyricsForTrack: vi.fn()
}));

import { createMusicTools } from './music.ts';
import { GatewayDomainError, searchLyrics, searchLyricsForTrack } from '../../../../services/dataApiClient.ts';
import { createMusicPlay } from '../../../music/application/play.ts';

const musicTools = createMusicTools(deps);

function tool(name: string) {
	const found = musicTools.find((entry) => entry.name === name);
	if (!found) throw new Error(`${name} tool not registered`);
	return found;
}

const ctx = {
	guildId: 'g1',
	channelId: 'c1',
	voiceChannelId: 'v1',
	member: {} as AiToolContext['member'],
	userId: 'u1',
	username: 'user'
} satisfies AiToolContext;

beforeEach(() => {
	vi.clearAllMocks();
	getPlayer.mockReturnValue({ guildId: 'g1' });
});
afterEach(() => vi.unstubAllGlobals());

describe('music_filter ai tool (필터 서비스 위임 계약)', () => {
	const filterTool = tool('music_filter');
	const stateWith = (toggles: string[], eqPresetId: string | null = null) => ({
		toggles,
		eq: new Array(10).fill(0),
		eqPreset: eqPresetId ? { kind: 'builtin', id: eqPresetId, name: eqPresetId, modified: false } : null
	});

	it('효과를 토글하고 서비스가 돌려준 상태를 알려준다', async () => {
		filters.toggle.mockResolvedValue({ state: stateWith(['nightcore']), enabled: true });
		filters.getState.mockReturnValue(stateWith(['nightcore']));

		const result = JSON.parse(await filterTool.execute({ preset: 'nightcore' }, ctx));

		expect(filters.toggle).toHaveBeenCalledWith(actor, 'nightcore');
		expect(result).toEqual({ status: 'ok', preset: 'nightcore', enabled: true, active_filters: ['nightcore'], eq_preset: null });
	});

	it('이퀄라이저 프리셋을 적용한다', async () => {
		filters.getState.mockReturnValue(stateWith([], 'bass'));

		const result = JSON.parse(await filterTool.execute({ eq_preset: 'bass' }, ctx));

		expect(filters.applyBuiltinEqPreset).toHaveBeenCalledWith(actor, 'bass');
		expect(filters.toggle).not.toHaveBeenCalled();
		expect(result).toEqual({ status: 'ok', active_filters: [], eq_preset: 'bass' });
	});

	it('내 EQ 프리셋을 이름으로 찾아 적용하고, 없으면 저장된 이름을 알려준다', async () => {
		const presetId = 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e';
		filters.listUserEqPresets.mockResolvedValue([{ id: presetId, name: '내 베이스', bands: new Array(10).fill(1) }]);
		filters.getState.mockReturnValue(stateWith([]));

		await filterTool.execute({ user_eq_preset: '내 베이스' }, ctx);
		expect(filters.applyUserEqPreset).toHaveBeenCalledWith(actor, presetId);

		await expect(filterTool.execute({ user_eq_preset: '없는 이름' }, ctx)).rejects.toThrow('저장된 프리셋: 내 베이스');
	});

	it('reset은 효과와 이퀄라이저를 모두 비운다', async () => {
		const result = JSON.parse(await filterTool.execute({ preset: 'reset' }, ctx));

		expect(filters.reset).toHaveBeenCalledWith(actor);
		expect(result).toEqual({ status: 'ok', active_filters: [], eq_preset: null });
	});

	it('알 수 없는 프리셋, 빈 호출, 서비스의 권한 거절을 그대로 알린다', async () => {
		await expect(filterTool.execute({ preset: 'bassboost' }, ctx)).rejects.toThrow('알 수 없는 필터 프리셋이에요.');
		await expect(filterTool.execute({}, ctx)).rejects.toThrow('필터나 EQ 프리셋을 지정해 주세요.');

		filters.toggle.mockRejectedValue(new AppError('forbidden', 'DJ 역할을 가지고 있거나 혼자일 때만', { ephemeral: true }));
		await expect(filterTool.execute({ preset: 'karaoke' }, ctx)).rejects.toThrow('DJ 역할을 가지고 있거나');
	});
});

describe('music_play ai tool (재생/대기열 신호 계약)', () => {
	const playTool = tool('music_play');

	const requested = {
		info: {
			title: '제목',
			author: '가수',
			duration: 180_000,
			uri: 'https://youtu.be/x',
			artworkUrl: 'https://img/x.jpg',
			identifier: 'req-1'
		}
	};

	// nowPlayingTrack()이 읽는 단일 소스 — confirmedNowPlaying 우선, 없으면 queue.current 폴백
	function makePlayer(overrides: Record<string, unknown> = {}) {
		return {
			guildId: 'g1',
			queue: { tracks: [], current: null },
			transitionState: { confirmedNowPlaying: null },
			...overrides
		} as Record<string, any>;
	}

	beforeEach(() => {
		getOrCreatePlayer.mockResolvedValue(makePlayer());
		connectPlayer.mockResolvedValue(undefined);
		ensurePlayback.mockResolvedValue(undefined);
		search.mockResolvedValue({ loadType: 'track', tracks: [requested] });
	});

	it('확정된 nowPlaying이 신청 곡이면 action: playing과 전체 메타데이터를 돌려준다', async () => {
		enqueueTrack.mockResolvedValue({ wasIdle: true });
		getOrCreatePlayer.mockResolvedValue(makePlayer({ transitionState: { confirmedNowPlaying: requested } }));

		const result = JSON.parse(await playTool.execute({ query: '곡' }, ctx));

		expect(result).toEqual({
			status: 'ok',
			action: 'playing',
			track: { title: '제목', author: '가수', length_ms: 180_000, url: 'https://youtu.be/x', thumbnail: 'https://img/x.jpg' },
			queue_size: 0,
			queue_position: null
		});
	});

	it('다른 곡이 재생 중이고 신청 곡이 대기열에만 있으면 action: queued와 위치를 돌려준다', async () => {
		enqueueTrack.mockResolvedValue({ wasIdle: false });
		getOrCreatePlayer.mockResolvedValue(
			makePlayer({
				queue: { tracks: [{ info: { identifier: 'other-2' } }, requested] },
				transitionState: { confirmedNowPlaying: { info: { identifier: 'other-1' } } }
			})
		);

		const result = JSON.parse(await playTool.execute({ query: '곡' }, ctx));

		expect(result.action).toBe('queued');
		expect(result.queue_position).toBe(2);
		expect(result.track.title).toBe('제목');
	});

	it('추천곡 크로스페이드를 끊고 즉시 재생하는 경우에도(wasIdle:false) action: playing을 돌려준다', async () => {
		enqueueTrack.mockResolvedValue({ wasIdle: false });
		getOrCreatePlayer.mockResolvedValue(makePlayer({ transitionState: { confirmedNowPlaying: requested } }));

		const result = JSON.parse(await playTool.execute({ query: '곡' }, ctx));

		expect(result.action).toBe('playing');
		expect(result.queue_position).toBeNull();
	});
});

describe('music_seek ai tool (시간 파싱 후 유스케이스 위임)', () => {
	const seekTool = tool('music_seek');
	const track = { info: { duration: 7_200_000, isStream: false, title: 't', author: 'a' } };

	it('"1:30"과 "90"을 밀리초로 해석해 유스케이스에 넘긴다', async () => {
		music.seek.mockImplementation(async (_actor: unknown, positionMs: number) => ({ positionMs, track }));

		expect(JSON.parse(await seekTool.execute({ time: '1:30' }, ctx))).toMatchObject({ status: 'ok', seeked_to_ms: 90_000 });
		expect(music.seek).toHaveBeenLastCalledWith(actor, 90_000);

		expect(JSON.parse(await seekTool.execute({ time: '0:45' }, ctx))).toMatchObject({ seeked_to_ms: 45_000 });
		expect(JSON.parse(await seekTool.execute({ time: '1:02:03' }, ctx))).toMatchObject({ seeked_to_ms: 3_723_000 });
	});

	it('파싱에 실패한 시간은 NaN으로 넘겨 유스케이스가 거절하게 한다', async () => {
		music.seek.mockRejectedValue(new AppError('invalid_input', '<:error:1> 올바른 시간 형식이 아니에요.'));
		await expect(seekTool.execute({ time: 'abc' }, ctx)).rejects.toThrow(new Error('올바른 시간 형식이 아니에요.'));
		expect(music.seek).toHaveBeenLastCalledWith(actor, Number.NaN);
	});

	it('DM이나 멤버 없는 컨텍스트에서는 유스케이스를 부르지 않는다', async () => {
		await expect(seekTool.execute({ time: '10' }, { ...ctx, member: null })).rejects.toThrow('DM에서는');
		expect(music.seek).not.toHaveBeenCalled();
	});
});

describe('music_pause ai tool (토글 어댑터)', () => {
	const pauseTool = tool('music_pause');

	it('재생 중이면 pause 유스케이스를 호출한다', async () => {
		getPlayer.mockReturnValue({ paused: false });
		music.pause.mockResolvedValue({ paused: true });
		expect(JSON.parse(await pauseTool.execute({}, ctx))).toEqual({ status: 'paused' });
		expect(music.pause).toHaveBeenCalledWith(actor);
		expect(music.resume).not.toHaveBeenCalled();
	});

	it('일시정지 중이면 resume 유스케이스를 호출한다', async () => {
		getPlayer.mockReturnValue({ paused: true });
		music.resume.mockResolvedValue({ resumed: true });
		expect(JSON.parse(await pauseTool.execute({}, ctx))).toEqual({ status: 'resumed' });
		expect(music.resume).toHaveBeenCalledWith(actor);
		expect(music.pause).not.toHaveBeenCalled();
	});

	it('유스케이스의 인가 거절을 안내 문구 Error로 전달한다', async () => {
		getPlayer.mockReturnValue({ paused: false });
		music.pause.mockRejectedValue(new AppError('forbidden', '<:volume_muted:1> DJ 역할이 필요해요.'));
		await expect(pauseTool.execute({}, ctx)).rejects.toThrow(new Error('DJ 역할이 필요해요.'));
	});
});

describe('music_stop ai tool', () => {
	it('유스케이스에 위임하고 stopped를 돌려준다', async () => {
		music.stop.mockResolvedValue({ stopped: true });
		expect(JSON.parse(await tool('music_stop').execute({}, ctx))).toEqual({ status: 'stopped' });
		expect(music.stop).toHaveBeenCalledWith(actor);
	});

	it('유스케이스의 거절을 안내 문구 Error로 전달한다', async () => {
		music.stop.mockRejectedValue(new AppError('not_found', '<:error:1> 재생 중인 곡이 없어요.'));
		await expect(tool('music_stop').execute({}, ctx)).rejects.toThrow(new Error('재생 중인 곡이 없어요.'));
	});
});

describe('music_volume / music_repeat ai tools', () => {
	it('볼륨을 주면 반올림해 유스케이스에 넘기고 결과를 돌려준다', async () => {
		music.setVolume.mockResolvedValue({ volume: 70, playing: true });
		expect(JSON.parse(await tool('music_volume').execute({ volume: 69.6 }, ctx))).toEqual({ status: 'ok', volume: 70, is_playing: true });
		expect(music.setVolume).toHaveBeenCalledWith(actor, 70);
	});

	it('반복 모드를 주면 유스케이스에 넘기고 저장된 모드를 돌려준다', async () => {
		music.setRepeat.mockResolvedValue({ mode: 'queue', playing: true });
		expect(JSON.parse(await tool('music_repeat').execute({ mode: 'queue' }, ctx))).toEqual({ status: 'ok', mode: 'queue' });
		expect(music.setRepeat).toHaveBeenCalledWith(actor, 'queue');
	});
});

describe('music_skip ai tool (즉시 건너뛰기 유스케이스 위임)', () => {
	const skipTool = tool('music_skip');

	it('유스케이스로 건너뛰고 다음 곡을 알려준다', async () => {
		const next = { info: { title: '다음 곡', author: '가수', duration: 1000, uri: 'u', artworkUrl: null } };
		getPlayer.mockReturnValue({ queue: { current: next }, transitionState: undefined });
		music.skipNow.mockResolvedValue({ skipped: true });
		const result = JSON.parse(await skipTool.execute({}, ctx));
		expect(music.skipNow).toHaveBeenCalledExactlyOnceWith(actor);
		expect(skip).not.toHaveBeenCalled();
		expect(result).toMatchObject({ status: 'ok', now_playing: { title: '다음 곡' } });
	});

	it('유스케이스의 거절은 안내 문구 그대로 도구 오류가 된다', async () => {
		music.skipNow.mockRejectedValue(new AppError('not_found', '<:error:1> 대기열에 곡이 없어요.'));
		await expect(skipTool.execute({}, ctx)).rejects.toThrow('대기열에 곡이 없어요.');
	});
});

describe('music_previous ai tool (이전곡 유스케이스 위임)', () => {
	const previousTool = tool('music_previous');

	it('유스케이스로 이전곡을 재생하고 그 곡을 알려준다', async () => {
		music.previous.mockResolvedValue({ track: { info: { title: '이전 곡', author: '가수', duration: 1000, uri: 'u', artworkUrl: null } } });
		const result = JSON.parse(await previousTool.execute({}, ctx));
		expect(music.previous).toHaveBeenCalledExactlyOnceWith(actor);
		expect(result).toMatchObject({ status: 'ok', playing: { title: '이전 곡' } });
	});

	it('유스케이스의 거절은 안내 문구 그대로 도구 오류가 된다', async () => {
		music.previous.mockRejectedValue(new AppError('not_found', '<:error:1> 이전에 재생한 곡이 없어요.'));
		await expect(previousTool.execute({}, ctx)).rejects.toThrow('이전에 재생한 곡이 없어요.');
	});
});

describe('music_lyrics ai tool (결과 없음과 실패 구분)', () => {
	const lyricsTool = tool('music_lyrics');

	it('data-api가 가사 없음으로 답하면 오류가 아니라 찾을 수 없다고 알린다', async () => {
		vi.mocked(searchLyrics).mockRejectedValue(new GatewayDomainError('lyrics_not_found', '가사를 찾지 못했어요.'));
		await expect(lyricsTool.execute({ query: '없는 노래' }, ctx)).rejects.toThrow('**없는 노래**에 대한 가사를 찾을 수 없었어요.');
	});

	it('지금 곡은 제목, 가수, 길이로 찾고 검색어로 넘어가지 않는다', async () => {
		vi.mocked(searchLyrics).mockClear();
		vi.mocked(searchLyricsForTrack).mockRejectedValue(new GatewayDomainError('lyrics_not_found', '가사를 찾지 못했어요.'));
		getPlayer.mockReturnValue({ queue: { current: { info: { title: '밤편지', author: '아이유', duration: 253_000, sourceName: 'spotify' } } } });
		await expect(lyricsTool.execute({}, ctx)).rejects.toThrow('가사를 찾을 수 없었어요.');
		expect(searchLyricsForTrack).toHaveBeenCalledWith(expect.objectContaining({ title: '밤편지', artist: '아이유', durationMs: 253_000 }));
		expect(searchLyrics).not.toHaveBeenCalled();
	});

	it('실제 실패는 검색 오류로 알린다', async () => {
		vi.mocked(searchLyrics).mockRejectedValue(new GatewayDomainError('upstream_failed', '외부 API 호출에 실패했어요.'));
		await expect(lyricsTool.execute({ query: '노래' }, ctx)).rejects.toThrow('가사를 검색하지 못했어요.');
	});
});

describe('대기열 도구는 공용 유스케이스로 인가받아요', () => {
	const track = { info: { title: '곡', author: '가수', duration: 1_000 } };

	it('1부터 세는 위치를 0부터 세는 인덱스로 바꿔 넘겨요', async () => {
		queueControl.shuffle.mockResolvedValue({ count: 3 });
		queueControl.remove.mockResolvedValue({ track, position: 2 });
		queueControl.move.mockResolvedValue({ track, from: 3, to: 1 });

		expect(JSON.parse(await tool('music_shuffle').execute({}, ctx))).toMatchObject({ status: 'ok', queue_size: 3 });
		await tool('music_remove').execute({ position: 2 }, ctx);
		await tool('music_move').execute({ from: 3, to: 1 }, ctx);

		expect(queueControl.shuffle).toHaveBeenCalledWith(actor, expect.anything());
		expect(queueControl.remove).toHaveBeenCalledWith(actor, 1, expect.anything());
		expect(queueControl.move).toHaveBeenCalledWith(actor, 2, 0, expect.anything());
	});

	it('다른 음성 채널에 있어 거절되면 안내 문구로 전해요', async () => {
		const denied = new AppError('forbidden', '같은 음성 채널에 들어와 주세요.');
		for (const method of Object.values(queueControl)) method.mockRejectedValue(denied);
		await expect(tool('music_shuffle').execute({}, ctx)).rejects.toThrow('같은 음성 채널');
		await expect(tool('music_remove').execute({ position: 1 }, ctx)).rejects.toThrow('같은 음성 채널');
		await expect(tool('music_move').execute({ from: 1, to: 2 }, ctx)).rejects.toThrow('같은 음성 채널');
	});
});
