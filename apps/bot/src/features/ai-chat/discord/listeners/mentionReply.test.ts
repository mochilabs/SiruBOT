import { describe, expect, it, vi } from 'vitest';

const container = vi.hoisted(() => ({
	client: { user: { id: '1' } },
	aiChat: { getAiChatPolicy: vi.fn(), acquireChatTurn: vi.fn() },
	aiChatHistory: { isAiAssistantMessage: vi.fn() }
}));

vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', () => ({
	Events: { MessageCreate: 'messageCreate' },
	Listener: class {
		public container = container;
	}
}));

import { MentionReplyListener } from './mentionReply.ts';

describe('MentionReplyListener', () => {
	it('DM 멘션에는 답하지 않고 기억도 읽지 않아요', async () => {
		const reply = vi.fn();
		const listener = new (MentionReplyListener as unknown as new () => { run: (message: never) => Promise<void> })();
		await listener.run({ inGuild: () => false, author: { bot: false, id: '2' }, content: '<@1> 안녕', guildId: null, reply } as never);
		expect(reply).not.toHaveBeenCalled();
		expect(container.aiChat.getAiChatPolicy).not.toHaveBeenCalled();
		expect(container.aiChat.acquireChatTurn).not.toHaveBeenCalled();
	});
});
