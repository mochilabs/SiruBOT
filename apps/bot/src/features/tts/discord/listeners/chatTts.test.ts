import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	container: {
		logger: { error: vi.fn() },
		audio: { getPlayer: vi.fn() },
		ttsService: { isEnabled: vi.fn() },
		guildService: {},
		guildChannels: { getPanelChannel: vi.fn() },
		guildChatPolicy: { getTtsSettings: vi.fn(), getCustomCommandPrefix: vi.fn(), getTtsAutoJoin: vi.fn() },
		ttsUserSettings: { get: vi.fn() },
		chatTtsService: { handleMessage: vi.fn(), ensureVoiceSession: vi.fn() }
	}
}));

vi.mock('../../../../services/guildSettings/modules.ts', () => ({ isMessageFeatureEnabled: async () => true }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', () => ({
	Events: { MessageCreate: 'messageCreate' },
	Listener: class {
		public container = mocks.container;
	}
}));
vi.mock('../../application/chatTts.ts', () => ({ preprocessTtsMessage: (message: { content: string }) => message.content }));

import { ChatTtsListener } from './chatTts.ts';
vi.mock('../../../../services/guildSettings/channels.ts', () => mocks.container.guildChannels);
vi.mock('../../../../services/guildSettings/chatPolicy.ts', async (orig) => ({ ...(await orig()), ...mocks.container.guildChatPolicy }));

const PRESET = { enabled: true, voice: null, channel: 'both' };

function message(channelId: string, content = '안녕', voiceChannelId: string | null = 'vc-1') {
	return {
		inGuild: () => true,
		author: { bot: false, id: 'user-1' },
		webhookId: null,
		channel: { type: 0 },
		content,
		member: { voice: { channelId: voiceChannelId } },
		channelId,
		guildId: 'guild-1'
	} as never;
}

function run(msg: never) {
	return new (ChatTtsListener as unknown as new () => { run: (m: never) => Promise<void> })().run(msg);
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.container.audio.getPlayer.mockReturnValue({ connected: true, voiceChannelId: 'vc-1', textChannelId: 'session-text' });
	mocks.container.ttsService.isEnabled.mockReturnValue(true);
	mocks.container.guildChannels.getPanelChannel.mockResolvedValue('panel');
	mocks.container.guildChatPolicy.getTtsSettings.mockResolvedValue({ enabled: false, enabledChannelIds: ['allowed'], disabledChannelIds: [] });
	mocks.container.guildChatPolicy.getCustomCommandPrefix.mockResolvedValue('!');
	mocks.container.ttsUserSettings.get.mockResolvedValue(PRESET);
	mocks.container.guildChatPolicy.getTtsAutoJoin.mockResolvedValue(true);
	mocks.container.chatTtsService.ensureVoiceSession.mockResolvedValue({ connected: true, voiceChannelId: 'vc-1' });
});

describe('ChatTtsListener 채널 정책', () => {
	it('허용 목록의 채널은 읽는다', async () => {
		await run(message('allowed'));
		expect(mocks.container.chatTtsService.handleMessage).toHaveBeenCalledTimes(1);
	});

	it('허용 목록에 없어도 플레이어 세션의 텍스트 채널이면 읽는다', async () => {
		await run(message('session-text'));
		expect(mocks.container.chatTtsService.handleMessage).toHaveBeenCalledTimes(1);
	});

	it('봇과 다른 음성 채널에 있거나 음성 채널에 없으면 읽지 않는다', async () => {
		await run(message('allowed', '안녕', 'vc-other'));
		await run(message('allowed', '안녕', null));
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
	});

	it('고정 패널 채널은 허용 목록에 있거나 세션 채널이어도 읽지 않고 음성 채널에도 들어가지 않는다', async () => {
		mocks.container.guildChannels.getPanelChannel.mockResolvedValue('allowed');
		await run(message('allowed'));
		mocks.container.guildChannels.getPanelChannel.mockResolvedValue('session-text');
		await run(message('session-text'));
		mocks.container.audio.getPlayer.mockReturnValue(undefined);
		await run(message('session-text'));
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
		expect(mocks.container.chatTtsService.ensureVoiceSession).not.toHaveBeenCalled();
	});

	it('허용 목록도 세션 채널도 아니면 읽지 않는다', async () => {
		await run(message('other'));
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
	});

	it('길드 TTS가 꺼져 있으면 세션 채널도 읽지 않는다', async () => {
		mocks.container.guildChatPolicy.getTtsSettings.mockResolvedValue({ enabled: false, enabledChannelIds: [], disabledChannelIds: [] });
		await run(message('session-text'));
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
	});

	it('플레이어가 연결 중이면 조인하지 않고 읽지 않는다', async () => {
		mocks.container.audio.getPlayer.mockReturnValue({ connected: false, voiceChannelId: 'vc-1' });
		await run(message('allowed'));
		expect(mocks.container.chatTtsService.ensureVoiceSession).not.toHaveBeenCalled();
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
	});

	it('플레이어가 없고 자동 입장이 켜져 있으면 작성자의 음성 채널에 들어가 읽는다', async () => {
		mocks.container.audio.getPlayer.mockReturnValue(null);
		await run(message('allowed'));
		expect(mocks.container.chatTtsService.ensureVoiceSession).toHaveBeenCalledWith('guild-1', 'vc-1', 'allowed');
		expect(mocks.container.chatTtsService.handleMessage).toHaveBeenCalledTimes(1);
	});

	it('자동 입장이 꺼져 있으면 들어가지 않는다', async () => {
		mocks.container.audio.getPlayer.mockReturnValue(null);
		mocks.container.guildChatPolicy.getTtsAutoJoin.mockResolvedValue(false);
		await run(message('allowed'));
		expect(mocks.container.chatTtsService.ensureVoiceSession).not.toHaveBeenCalled();
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
	});

	it('작성자가 음성 채널에 없으면 들어가지 않는다', async () => {
		mocks.container.audio.getPlayer.mockReturnValue(null);
		await run(message('allowed', '안녕', null));
		expect(mocks.container.chatTtsService.ensureVoiceSession).not.toHaveBeenCalled();
	});

	it('조인에 실패하면 읽지 않는다', async () => {
		mocks.container.audio.getPlayer.mockReturnValue(null);
		mocks.container.chatTtsService.ensureVoiceSession.mockResolvedValue(null);
		await run(message('allowed'));
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
	});

	it('플레이어가 없으면 세션 채널 예외 없이 허용 채널만 읽는다', async () => {
		mocks.container.audio.getPlayer.mockReturnValue(null);
		await run(message('other'));
		expect(mocks.container.chatTtsService.ensureVoiceSession).not.toHaveBeenCalled();
	});

	it('사용자가 opt-in하지 않았으면 세션 채널이라도 읽지 않는다', async () => {
		mocks.container.ttsUserSettings.get.mockResolvedValue({ ...PRESET, enabled: false });
		await run(message('session-text'));
		expect(mocks.container.chatTtsService.handleMessage).not.toHaveBeenCalled();
	});
});
