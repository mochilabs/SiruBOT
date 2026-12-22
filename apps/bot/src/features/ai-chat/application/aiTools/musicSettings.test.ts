import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';
import type { AiTool, AiToolContext } from './types.ts';

const mocks = vi.hoisted(() => ({
	getVolume: vi.fn(),
	getRepeat: vi.fn(),
	setRepeat: vi.fn(),
	getRelated: vi.fn(),
	setRelated: vi.fn(),
	getMixerSettings: vi.fn(),
	setSilenceSkip: vi.fn(),
	setCrossfade: vi.fn(),
	setNormalization: vi.fn(),
	getTtsAnnounceMode: vi.fn(),
	setTtsAnnounceMode: vi.fn(),
	getEnableController: vi.fn(),
	setEnableController: vi.fn(),
	getGuild: vi.fn(),
	setSponsorBlockSegments: vi.fn(),
	getDJRole: vi.fn(),
	getPlayer: vi.fn(),
	checkManageGuild: vi.fn(),
	queueRelatedUpfront: vi.fn(),
	setVolume: vi.fn(),
	setRepeatUseCase: vi.fn(),
	updateVolume: vi.fn()
}));
const actor = vi.hoisted(() => ({ guildId: 'test-guild', userId: 'user-1' }));

const deps = {
	musicPort: {
		actorFromMember: () => actor,
		queueRelatedUpfront: mocks.queueRelatedUpfront,
		checkManageGuild: mocks.checkManageGuild
	} as never,
	guildService: { getGuild: mocks.getGuild } as never,
	settings: {
		getVolume: mocks.getVolume,
		getRepeat: mocks.getRepeat,
		setRepeat: mocks.setRepeat,
		getRelated: mocks.getRelated,
		setRelated: mocks.setRelated,
		getMixerSettings: mocks.getMixerSettings,
		setSilenceSkip: mocks.setSilenceSkip,
		setCrossfade: mocks.setCrossfade,
		setNormalization: mocks.setNormalization,
		getTtsAnnounceMode: mocks.getTtsAnnounceMode,
		setTtsAnnounceMode: mocks.setTtsAnnounceMode,
		getEnableController: mocks.getEnableController,
		setEnableController: mocks.setEnableController,
		setSponsorBlockSegments: mocks.setSponsorBlockSegments,
		getDJRole: mocks.getDJRole,
		updateVolume: mocks.updateVolume
	} as never,
	getMusic: () => ({ setVolume: mocks.setVolume, setRepeat: mocks.setRepeatUseCase }) as never,
	getAudio: () => ({ getPlayer: mocks.getPlayer }) as never,
	sponsorBlock: { refreshSettings: vi.fn() } as never,
	mixerService: {
		clearNext: vi.fn(),
		preloadUpcoming: vi.fn(),
		setCrossfade: vi.fn(),
		setNormalization: vi.fn()
	} as never
};

import { createMusicSettingsTools } from './musicSettings.ts';

const [musicSettingsGetTool, musicSettingsSetTool] = createMusicSettingsTools(deps) as [AiTool, AiTool];

function createMockContext(overrides: Partial<AiToolContext> = {}): AiToolContext {
	return {
		guildId: 'test-guild',
		channelId: 'test-channel',
		voiceChannelId: null,
		member: {
			displayName: '테스터',
			permissions: { has: () => false },
			roles: { cache: new Map([['dj-role', {}]]) }
		} as never,
		userId: 'user-1',
		username: 'tester',
		...overrides
	};
}

describe('musicSettingsGetTool', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getVolume.mockResolvedValue(80);
		mocks.getRepeat.mockResolvedValue('off');
		mocks.getRelated.mockResolvedValue(true);
		mocks.getMixerSettings.mockResolvedValue({
			silenceSkip: true,
			crossfadeEnabled: false,
			crossfadeMs: 3000,
			normalizationEnabled: true
		});
		mocks.getTtsAnnounceMode.mockResolvedValue('sequential');
		mocks.getEnableController.mockResolvedValue(true);
		mocks.getGuild.mockResolvedValue({
			sponsorBlockSegments: ['sponsor']
		});
		mocks.getPlayer.mockReturnValue(null);
	});

	it('서버의 전체 음악 설정을 올바르게 반환한다', async () => {
		const ctx = createMockContext();
		const raw = await musicSettingsGetTool.execute({}, ctx);
		const data = JSON.parse(raw);

		expect(data).toEqual({
			status: 'ok',
			volume: 80,
			repeat: 'off',
			autoplay: true,
			silence_skip: true,
			crossfade: {
				enabled: false,
				duration_seconds: 3
			},
			normalization: true,
			announce_mode: 'sequential',
			controller: true,
			sponsorblock: {
				enabled: true,
				segments: ['sponsor']
			},
			is_playing: false
		});
	});

	it('DM 컨텍스트에서는 에러를 던진다', async () => {
		const ctx = createMockContext({ guildId: null });
		await expect(musicSettingsGetTool.execute({}, ctx)).rejects.toThrow('서버 채널에서만');
	});
});

describe('musicSettingsSetTool (2차 권한 검사 및 설정 변경)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.checkManageGuild.mockReturnValue(false);
		mocks.getDJRole.mockResolvedValue('other-role');
		mocks.getMixerSettings.mockResolvedValue({
			silenceSkip: true,
			crossfadeEnabled: false,
			crossfadeMs: 3000,
			normalizationEnabled: false
		});
		mocks.setVolume.mockResolvedValue({ volume: 90, playing: false });
		mocks.setRepeatUseCase.mockResolvedValue({ mode: 'track', playing: false });
		mocks.setRelated.mockResolvedValue(true);
		mocks.setCrossfade.mockResolvedValue({ crossfadeEnabled: true, crossfadeMs: 4000 });
		mocks.setTtsAnnounceMode.mockResolvedValue('parallel');
		mocks.getPlayer.mockReturnValue({});
	});

	it('권한이 없는 유저(관리자 X, DJ X)의 변경 요청은 2차 검사에서 거부된다', async () => {
		mocks.checkManageGuild.mockReturnValue(false);
		mocks.getDJRole.mockResolvedValue('other-role');

		const ctx = createMockContext();
		await expect(musicSettingsSetTool.execute({ silence_skip: true }, ctx)).rejects.toThrow(
			'음악 설정을 변경할 권한이 없어요. 서버에 설정된 DJ 역할 또는 서버 관리 권한이 필요해요.'
		);
	});

	it('DJ 역할을 정하지 않은 서버에서는 일반 멤버가 저장된 설정을 바꿀 수 없다', async () => {
		mocks.getDJRole.mockResolvedValue(null);
		await expect(musicSettingsSetTool.execute({ silence_skip: true }, createMockContext())).rejects.toThrow('음악 설정을 변경할 권한이 없어요');
		expect(mocks.setSilenceSkip).not.toHaveBeenCalled();
	});

	it('서버 관리자(ManageGuild)는 DJ 역할이 없어도 설정을 변경할 수 있다', async () => {
		mocks.checkManageGuild.mockReturnValue(true);
		mocks.getDJRole.mockResolvedValue('other-role');
		mocks.getPlayer.mockReturnValue(undefined);

		const ctx = createMockContext();
		const raw = await musicSettingsSetTool.execute({ silence_skip: true }, ctx);
		const res = JSON.parse(raw);

		expect(res.status).toBe('ok');
		expect(mocks.setSilenceSkip).toHaveBeenCalledWith('test-guild', true);
		expect(res.updated).toEqual({ silence_skip: true });
	});

	it('DJ 역할을 가진 유저는 관리자 권한이 없어도 음악 설정을 변경할 수 있다', async () => {
		mocks.checkManageGuild.mockReturnValue(false);
		mocks.getDJRole.mockResolvedValue('dj-role');

		const ctx = createMockContext();
		const raw = await musicSettingsSetTool.execute({ autoplay: true, repeat: 'track' }, ctx);
		const res = JSON.parse(raw);

		expect(res.status).toBe('ok');
		expect(mocks.setRelated).toHaveBeenCalledWith('test-guild', true);
		expect(mocks.setRepeatUseCase).toHaveBeenCalledWith(actor, 'track');
		expect(res.updated).toEqual({ autoplay: true, repeat: 'track' });
	});

	it('볼륨만 바꾸는 요청은 공용 유스케이스가 인가하고, 설정 권한(2차 검사)은 요구하지 않는다', async () => {
		mocks.checkManageGuild.mockReturnValue(false);
		mocks.getDJRole.mockResolvedValue('other-role');

		const raw = await musicSettingsSetTool.execute({ volume: 90.4 }, createMockContext());

		expect(mocks.setVolume).toHaveBeenCalledWith(actor, 90);
		expect(JSON.parse(raw).updated).toEqual({ volume: 90 });
	});

	it('볼륨과 다른 설정을 함께 바꾸면 설정 권한도 요구한다', async () => {
		mocks.checkManageGuild.mockReturnValue(false);
		mocks.getDJRole.mockResolvedValue('other-role');

		await expect(musicSettingsSetTool.execute({ volume: 90, silence_skip: true }, createMockContext())).rejects.toThrow(
			'음악 설정을 변경할 권한이 없어요'
		);
		expect(mocks.setVolume).not.toHaveBeenCalled();
	});

	it('유스케이스의 인가·범위 거절은 앱 이모지 마크업을 뗀 안내 문구의 Error로 전달한다', async () => {
		mocks.setVolume.mockRejectedValueOnce(new AppError('forbidden', '<:volume_muted:123> 이 명령어는 DJ 역할이 필요해요.'));
		await expect(musicSettingsSetTool.execute({ volume: 90 }, createMockContext())).rejects.toThrow(new Error('이 명령어는 DJ 역할이 필요해요.'));

		mocks.setVolume.mockRejectedValueOnce(new AppError('invalid_input', '노래 볼륨은(는) **0**부터 **150**까지 설정할 수 있어요.'));
		await expect(musicSettingsSetTool.execute({ volume: 200 }, createMockContext())).rejects.toThrow('0**부터 **150');
	});

	it('반복 모드만 바꾸는 요청도 공용 유스케이스가 인가하고 설정 권한(2차 검사)은 요구하지 않는다', async () => {
		mocks.checkManageGuild.mockReturnValue(false);
		mocks.getDJRole.mockResolvedValue('other-role');

		const raw = await musicSettingsSetTool.execute({ repeat: 'track' }, createMockContext());

		expect(mocks.setRepeatUseCase).toHaveBeenCalledWith(actor, 'track');
		expect(JSON.parse(raw).updated).toEqual({ repeat: 'track' });
	});

	it('서버 채널의 멤버가 아니면 볼륨 변경을 거절한다', async () => {
		await expect(musicSettingsSetTool.execute({ volume: 90 }, createMockContext({ member: null }))).rejects.toThrow('DM에서는');
		expect(mocks.setVolume).not.toHaveBeenCalled();
	});

	describe('재생 중인 플레이어가 없을 때 (저장된 기본값만 변경)', () => {
		beforeEach(() => {
			mocks.getPlayer.mockReturnValue(undefined);
			mocks.updateVolume.mockResolvedValue({ volume: 70 });
			mocks.setRepeat.mockResolvedValue('queue');
		});

		it('설정 권한이 없으면 볼륨·반복만 바꾸는 요청도 거절한다', async () => {
			await expect(musicSettingsSetTool.execute({ volume: 70 }, createMockContext())).rejects.toThrow('음악 설정을 변경할 권한이 없어요');
			await expect(musicSettingsSetTool.execute({ repeat: 'queue' }, createMockContext())).rejects.toThrow('음악 설정을 변경할 권한이 없어요');
			expect(mocks.updateVolume).not.toHaveBeenCalled();
			expect(mocks.setRepeat).not.toHaveBeenCalled();
		});

		it('설정 권한이 있으면 음성 채널 밖에서도 유스케이스를 거치지 않고 저장한다', async () => {
			mocks.checkManageGuild.mockReturnValue(true);

			const raw = await musicSettingsSetTool.execute({ volume: 70.2, repeat: 'queue' }, createMockContext());

			expect(mocks.updateVolume).toHaveBeenCalledWith('test-guild', 70);
			expect(mocks.setRepeat).toHaveBeenCalledWith('test-guild', 'queue');
			expect(mocks.setVolume).not.toHaveBeenCalled();
			expect(mocks.setRepeatUseCase).not.toHaveBeenCalled();
			expect(JSON.parse(raw).updated).toEqual({ volume: 70, repeat: 'queue' });
		});

		it('범위를 벗어난 볼륨과 알 수 없는 반복 모드는 저장하지 않는다', async () => {
			mocks.getDJRole.mockResolvedValue('dj-role');

			await expect(musicSettingsSetTool.execute({ volume: 999 }, createMockContext())).rejects.toThrow('노래 볼륨은');
			await expect(musicSettingsSetTool.execute({ repeat: 'invalid' }, createMockContext())).rejects.toThrow('반복 모드 값이 올바르지 않아요.');
			expect(mocks.updateVolume).not.toHaveBeenCalled();
			expect(mocks.setRepeat).not.toHaveBeenCalled();
		});
	});

	it('반복 모드 유효성 검사', async () => {
		mocks.checkManageGuild.mockReturnValue(true);
		const ctx = createMockContext();

		mocks.setRepeatUseCase.mockRejectedValueOnce(new AppError('invalid_input', '<:error:1> 반복 모드 값이 올바르지 않아요.'));

		await expect(musicSettingsSetTool.execute({ repeat: 'invalid' }, ctx)).rejects.toThrow(new Error('반복 모드 값이 올바르지 않아요.'));
	});

	it('크로스페이드 지속 시간 유효성 검사 (1초~10초)', async () => {
		mocks.checkManageGuild.mockReturnValue(true);
		const ctx = createMockContext();

		await expect(musicSettingsSetTool.execute({ crossfade_enabled: true, crossfade_duration_seconds: 0.5 }, ctx)).rejects.toThrow(
			'1초에서 10초 사이'
		);
		await expect(musicSettingsSetTool.execute({ crossfade_enabled: true, crossfade_duration_seconds: 15 }, ctx)).rejects.toThrow(
			'1초에서 10초 사이'
		);
	});

	it('곡 안내 모드 유효성 검사 (sequential, parallel, interrupt)', async () => {
		mocks.checkManageGuild.mockReturnValue(true);
		const ctx = createMockContext();

		await expect(musicSettingsSetTool.execute({ announce_mode: 'loud' }, ctx)).rejects.toThrow('sequential, parallel, interrupt 중 하나');
	});

	it('변경할 항목이 하나도 없을 때 에러를 던진다', async () => {
		mocks.checkManageGuild.mockReturnValue(true);
		const ctx = createMockContext();

		await expect(musicSettingsSetTool.execute({}, ctx)).rejects.toThrow('변경할 음악 설정 항목이 지정되지 않았어요.');
	});
});
