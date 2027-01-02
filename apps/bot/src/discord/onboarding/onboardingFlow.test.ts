import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ container: {} as Record<string, unknown>, chatConfig: vi.fn(), getGuild: vi.fn(), ttsEnabled: vi.fn() }));
vi.mock('@sapphire/framework', () => ({ UserError: class extends Error {}, container: mocks.container }));
vi.mock('../utils/commandMentions.ts', () => ({ fetchCommandIndex: async () => new Map() }));
vi.mock('../../features/ai-chat/index.ts', () => ({ getChatConfig: mocks.chatConfig }));

import { buildGuide } from './onboardingFlow.ts';

const GUILD_ID = '200000000000000001';
const guide = async () => JSON.stringify((await buildGuide(GUILD_ID, ['music', 'ai', 'community'], true)).toJSON());

beforeEach(() => {
	vi.clearAllMocks();
	mocks.chatConfig.mockReturnValue({});
	mocks.ttsEnabled.mockReturnValue(true);
	mocks.getGuild.mockResolvedValue({ disabledModules: [] });
	Object.assign(mocks.container, { guildService: { getGuild: mocks.getGuild }, ttsService: { isEnabled: mocks.ttsEnabled } });
});

describe('buildGuide', () => {
	it('쓸 수 있는 기능을 모두 안내해요', async () => {
		const text = await guide();
		for (const line of ['/play', 'AI와 대화', '/tts', '/checkin', '/help']) expect(text).toContain(line);
	});

	it('서버가 끈 기능은 고른 목적이어도 빼요', async () => {
		mocks.getGuild.mockResolvedValue({ disabledModules: ['ai', 'community'] });
		const text = await guide();
		for (const line of ['AI와 대화', '/tts', '/checkin']) expect(text).not.toContain(line);
		expect(text).toContain('/play');
	});

	it('봇에 AI나 음성 서버가 없으면 그 줄만 빼요', async () => {
		mocks.chatConfig.mockReturnValue(null);
		expect(await guide()).not.toContain('AI와 대화');
		expect(await guide()).toContain('/tts');
		mocks.ttsEnabled.mockReturnValue(false);
		expect(await guide()).not.toContain('/tts');
	});
});
