import { describe, expect, it } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import {
	canAddTracks,
	canControlMusic,
	canPlayNext,
	createMusicAccess,
	hasRemoteControl,
	isDjOrAlone,
	isInBotVoice,
	MUSIC_ACCESS_MESSAGES
} from './access.ts';
import type { Actor } from './actor.ts';

function actor(overrides: Partial<Actor> = {}): Actor {
	return {
		guildId: 'guild',
		userId: 'user',
		voiceChannelId: 'vc-bot',
		isAdministrator: false,
		canManageGuild: false,
		roleIds: new Set<string>(),
		humansInVoiceChannel: 3,
		...overrides
	};
}

function access(options: { botChannel?: string | null; djRole?: string | null } = {}) {
	const { botChannel = 'vc-bot', djRole = null } = options;
	return createMusicAccess({
		getBotVoiceChannelId: () => botChannel,
		getDjRoleId: async () => djRole
	});
}

async function rejection(promise: Promise<void>): Promise<AppError> {
	const error = await promise.then(
		() => null,
		(thrown: unknown) => thrown
	);
	expect(error).toBeInstanceOf(AppError);
	return error as AppError;
}

describe('음성 채널 조건', () => {
	it('봇과 같은 채널이면 통과해요', async () => {
		await expect(access().authorize(actor())).resolves.toBeUndefined();
	});

	it('다른 채널이면 같은 채널 문구로 거절해요', async () => {
		const error = await rejection(access().authorize(actor({ voiceChannelId: 'vc-other' })));
		expect(error.kind).toBe('forbidden');
		expect(error.ephemeral).toBe(true);
		expect(error.userMessage).toBe(MUSIC_ACCESS_MESSAGES.sameVoiceRequired());
	});

	it('음성 채널에 없으면 접속 필요 문구로 거절해요', async () => {
		const error = await rejection(access().authorize(actor({ voiceChannelId: null, humansInVoiceChannel: 0 })));
		expect(error.kind).toBe('forbidden');
		expect(error.userMessage).toBe(MUSIC_ACCESS_MESSAGES.voiceRequired());
	});

	it('봇이 채널에 없으면 어느 채널이든 접속해 있으면 통과해요', async () => {
		await expect(access({ botChannel: null }).authorize(actor({ voiceChannelId: 'vc-any' }))).resolves.toBeUndefined();
	});

	it('봇이 채널에 없어도 미접속이면 거절해요', async () => {
		await rejection(access({ botChannel: null }).authorize(actor({ voiceChannelId: null })));
	});

	it('Administrator는 음성 채널 밖에서도, 다른 채널에서도 통과해요', async () => {
		await expect(access().authorize(actor({ isAdministrator: true, voiceChannelId: null }))).resolves.toBeUndefined();
		await expect(access().authorize(actor({ isAdministrator: true, voiceChannelId: 'vc-other' }))).resolves.toBeUndefined();
	});

	it('서버 관리 권한자와 DJ 역할 보유자도 음성 채널 밖에서 통과해요 (원격 제어)', async () => {
		await expect(access({ djRole: 'dj' }).authorize(actor({ canManageGuild: true, voiceChannelId: null }))).resolves.toBeUndefined();
		await expect(access({ djRole: 'dj' }).authorize(actor({ voiceChannelId: 'vc-other', roleIds: new Set(['dj']) }))).resolves.toBeUndefined();
	});

	it('역할이 없는 사용자는 다른 채널에서 거절돼요 (DJ 역할 미설정이어도)', async () => {
		const error = await rejection(access({ djRole: null }).authorize(actor({ voiceChannelId: 'vc-other' })));
		expect(error.userMessage).toBe(MUSIC_ACCESS_MESSAGES.sameVoiceRequired());
	});
});

describe('DJ 조건', () => {
	it('DJ 역할이 설정되지 않았으면 모두 통과해요', async () => {
		await expect(access({ djRole: null }).authorize(actor())).resolves.toBeUndefined();
	});

	it('DJ 역할 보유자는 통과해요', async () => {
		await expect(access({ djRole: 'dj' }).authorize(actor({ roleIds: new Set(['dj']) }))).resolves.toBeUndefined();
	});

	it('채널에 사람이 혼자면 DJ 역할 없이도 통과해요', async () => {
		await expect(access({ djRole: 'dj' }).authorize(actor({ humansInVoiceChannel: 1 }))).resolves.toBeUndefined();
	});

	it('DJ 역할이 없고 다른 사람이 있으면 DJ 문구로 거절해요', async () => {
		const error = await rejection(access({ djRole: 'dj' }).authorize(actor()));
		expect(error.kind).toBe('forbidden');
		expect(error.ephemeral).toBe(true);
		expect(error.userMessage).toBe(MUSIC_ACCESS_MESSAGES.djOnly('dj'));
		expect(error.userMessage).toContain('<@&dj> 역할이 있거나');
		expect(error.userMessage).not.toContain('투표');
	});

	it('곡을 넘기려다 막히면 투표로 넘길 수 있다고 함께 알려요', async () => {
		const error = await rejection(access({ djRole: 'dj' }).authorize(actor(), { skipping: true }));
		expect(error.userMessage).toContain('`/건너뛰기`로 투표를 열 수 있어요.');
	});

	it('Administrator는 DJ 역할 없이도 통과해요', async () => {
		await expect(access({ djRole: 'dj' }).authorize(actor({ isAdministrator: true }))).resolves.toBeUndefined();
	});

	it('dj: false면 DJ 조건을 건너뛰어요', async () => {
		await expect(access({ djRole: 'dj' }).authorize(actor(), { dj: false })).resolves.toBeUndefined();
	});

	it('음성 조건이 DJ 조건보다 먼저 거절해요', async () => {
		const error = await rejection(access({ djRole: 'dj' }).authorize(actor({ voiceChannelId: null, humansInVoiceChannel: 0 })));
		expect(error.userMessage).toBe(MUSIC_ACCESS_MESSAGES.voiceRequired());
	});
});

describe('순수 판정 함수', () => {
	it('isDjOrAlone은 음성 채널 밖이면 혼자 있음으로 보지 않아요', () => {
		expect(isDjOrAlone(actor({ voiceChannelId: null, humansInVoiceChannel: 1 }), 'dj')).toBe(false);
	});

	it('isInBotVoice는 같은 채널만 통과시켜요', () => {
		expect(isInBotVoice(actor(), 'vc-bot', null)).toBe(true);
		expect(isInBotVoice(actor(), 'vc-x', null)).toBe(false);
	});

	it('hasRemoteControl은 Administrator·서버 관리·DJ 역할만 인정해요', () => {
		expect(hasRemoteControl(actor(), 'dj')).toBe(false);
		expect(hasRemoteControl(actor({ isAdministrator: true }), null)).toBe(true);
		expect(hasRemoteControl(actor({ canManageGuild: true }), null)).toBe(true);
		expect(hasRemoteControl(actor({ roleIds: new Set(['dj']) }), 'dj')).toBe(true);
		expect(hasRemoteControl(actor({ roleIds: new Set(['dj']) }), null)).toBe(false);
	});

	it('canControlMusic은 authorize와 같은 결론을 내요', () => {
		expect(canControlMusic(actor(), 'vc-bot', null)).toBe(true);
		expect(canControlMusic(actor(), 'vc-bot', 'dj')).toBe(false);
		expect(canControlMusic(actor({ humansInVoiceChannel: 1 }), 'vc-bot', 'dj')).toBe(true);
		expect(canControlMusic(actor({ voiceChannelId: null, canManageGuild: true }), 'vc-bot', 'dj')).toBe(true);
		expect(canControlMusic(actor({ voiceChannelId: 'vc-x' }), 'vc-bot', null)).toBe(false);
	});

	it('canAddTracks는 같은 채널이면 누구나, 원격 권한자는 봇이 채널에 있을 때만 밖에서 허용해요', () => {
		expect(canAddTracks(actor(), 'vc-bot', 'dj')).toBe(true);
		expect(canAddTracks(actor({ voiceChannelId: 'vc-any' }), null, 'dj')).toBe(true);
		expect(canAddTracks(actor({ voiceChannelId: 'vc-x' }), 'vc-bot', 'dj')).toBe(false);
		expect(canAddTracks(actor({ voiceChannelId: null }), 'vc-bot', 'dj')).toBe(false);
		expect(canAddTracks(actor({ voiceChannelId: null, roleIds: new Set(['dj']) }), 'vc-bot', 'dj')).toBe(true);
		expect(canAddTracks(actor({ voiceChannelId: 'vc-x', canManageGuild: true }), 'vc-bot', null)).toBe(true);
		expect(canAddTracks(actor({ voiceChannelId: null, isAdministrator: true }), null, null)).toBe(false);
	});
});

describe('바로 다음에 넣기 권한', () => {
	it('DJ 역할이 없으면 누구나 할 수 있지만 번갈아 재생 중에는 관리자나 혼자일 때만 돼요', () => {
		expect(canPlayNext(actor(), null, false)).toBe(true);
		expect(canPlayNext(actor(), null, true)).toBe(false);
		expect(canPlayNext(actor({ humansInVoiceChannel: 1 }), null, true)).toBe(true);
		expect(canPlayNext(actor({ canManageGuild: true }), null, true)).toBe(true);
	});

	it('DJ 역할이 있으면 옮기기 권한과 같아요', () => {
		expect(canPlayNext(actor(), 'dj', true)).toBe(false);
		expect(canPlayNext(actor({ roleIds: new Set(['dj']) }), 'dj', true)).toBe(true);
	});
});
