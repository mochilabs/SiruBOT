import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	getPlayer: vi.fn(),
	ensureVoiceSession: vi.fn(),
	speakNow: vi.fn(),
	ensureUnblocked: vi.fn()
}));
vi.mock('@sapphire/framework', () => ({
	Command: class {},
	container: {
		audio: { getPlayer: mocks.getPlayer },
		chatTtsService: { ensureVoiceSession: mocks.ensureVoiceSession, speakNow: mocks.speakNow },
		ttsService: { isEnabled: () => true, listVoices: async () => [] },
		ttsUserSettings: { get: async () => ({}) }
	}
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => () => undefined }));
vi.mock('../../../lib/blockedScreen.ts', () => ({ ensureUnblocked: mocks.ensureUnblocked }));

import { ReadAloudCommand } from './commands/readAloud.ts';
import { speak } from './speak.ts';

const named = (entries: Record<string, object>) => new Map(Object.entries(entries));
const JOINED = { voiceChannelId: 'voice', connected: true };

function interactionWith(options: { joinable?: boolean; content?: string } = {}) {
	return {
		id: 'interaction',
		guildId: 'guild',
		channelId: 'text',
		user: { id: 'user' },
		inCachedGuild: () => true,
		member: { voice: { channelId: 'voice', channel: { id: 'voice', joinable: options.joinable ?? true } } },
		guild: {
			members: { me: null, cache: named({ 11: { displayName: '하루' } }) },
			roles: { cache: named({ 22: { name: '운영진' } }) },
			channels: { cache: named({ 33: { name: '수다방' } }) }
		},
		targetMessage: {
			content: options.content ?? '',
			mentions: { members: named({ 11: { displayName: '하루' } }), users: new Map(), roles: new Map(), channels: new Map() }
		},
		deferReply: vi.fn(),
		editReply: vi.fn()
	};
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.ensureUnblocked.mockResolvedValue(true);
	mocks.ensureVoiceSession.mockResolvedValue(JOINED);
	mocks.speakNow.mockResolvedValue({ mode: 'solo', voiceId: 'v' });
});

describe('/말하기', () => {
	it('시루가 음성 채널에 없으면 부른 사람의 채널로 들어가서 읽어요', async () => {
		await speak(interactionWith() as never, { text: '안녕' });
		expect(mocks.ensureVoiceSession).toHaveBeenCalledExactlyOnceWith('guild', 'voice', 'text');
		expect(mocks.speakNow).toHaveBeenCalledWith(JOINED, '안녕', {}, expect.objectContaining({ userId: 'user' }));
	});

	it('이미 들어와 있으면 그대로 읽어요', async () => {
		mocks.getPlayer.mockReturnValue(JOINED);
		await speak(interactionWith() as never, { text: '안녕' });
		expect(mocks.ensureVoiceSession).not.toHaveBeenCalled();
		expect(mocks.speakNow).toHaveBeenCalledOnce();
	});

	it('들어갈 권한이 없는 채널이면 읽지 않고 알려요', async () => {
		await expect(speak(interactionWith({ joinable: false }) as never, { text: '안녕' })).rejects.toThrow('들어갈 권한이 없어요');
		expect(mocks.speakNow).not.toHaveBeenCalled();
	});

	it('멘션과 주소를 읽을 수 있는 말로 바꾸고 글자 수를 지켜요', async () => {
		await speak(interactionWith() as never, { text: '<@11> <@&22> <#33> @everyone https://a.b' });
		expect(mocks.speakNow.mock.calls[0]![1]).toBe('하루 운영진 수다방 모두 링크');
		await speak(interactionWith() as never, { text: '가'.repeat(500) });
		expect(mocks.speakNow.mock.calls[1]![1]).toHaveLength(200);
	});
});

describe('메시지 메뉴 "소리 내어 읽기"', () => {
	const run = (interaction: ReturnType<typeof interactionWith>) => ReadAloudCommand.prototype.contextMenuRun(interaction as never);

	it('/말하기와 같은 길로 메시지를 읽어요', async () => {
		await run(interactionWith({ content: '<@11> 안녕' }));
		expect(mocks.ensureVoiceSession).toHaveBeenCalledOnce();
		expect(mocks.speakNow.mock.calls[0]![1]).toBe('하루 안녕');
	});

	it('읽을 글자가 없으면 들어가지 않고 알려요', async () => {
		await expect(run(interactionWith({ content: ' ' }))).rejects.toThrow('읽을 글자가 없어요');
		expect(mocks.ensureVoiceSession).not.toHaveBeenCalled();
	});
});
