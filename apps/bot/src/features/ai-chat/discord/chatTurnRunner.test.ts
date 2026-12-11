import { TextDisplayBuilder } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { runChatTurnToScreen } from './chatTurnRunner.ts';
import type { ChatPayload } from './views/chatView.ts';

function payloadText(payload: ChatPayload): string {
	return payload.components
		.filter((c): c is TextDisplayBuilder => c instanceof TextDisplayBuilder)
		.map((c) => c.toJSON().content ?? '')
		.join('\n');
}

describe('runChatTurnToScreen', () => {
	it('4000자를 넘는 최종 응답은 첫 메시지만 edit하고 나머지는 sendFollowUp으로 전송해요', async () => {
		const edit = vi.fn().mockResolvedValue(undefined);
		const sendFollowUp = vi.fn().mockResolvedValue(undefined);
		const releaseChatAbort = vi.fn();

		await runChatTurnToScreen({
			runChatTurn: vi.fn().mockResolvedValue({
				answer: `${'a'.repeat(3_900)}\n${'b'.repeat(1_000)}`,
				memoryUpdated: true
			}),
			registerChatAbort: () => ({ key: 'cancel-1', controller: new AbortController() }),
			releaseChatAbort,
			config: { apiUrl: 'http://llm.invalid/v1', apiKey: '', model: 'm', timeoutMs: 1000, streamUpdateMs: 450, thinkToken: false },
			userId: 'u1',
			channelId: 'c1',
			prompt: '안녕',
			images: [],
			toolContext: { guildId: 'g1', channelId: 'c1', voiceChannelId: null, member: null, userId: 'u1', username: 'user' },
			author: 'user',
			screen: {
				create: vi.fn().mockResolvedValue({ id: 'live-1' }),
				edit,
				sendFollowUp,
				confirm: vi.fn().mockResolvedValue(false)
			}
		});

		expect(edit).toHaveBeenCalledTimes(1);
		expect(sendFollowUp).toHaveBeenCalledTimes(1);
		expect(payloadText(edit.mock.calls[0]![0]).length).toBeLessThanOrEqual(4_000);
		const followUpText = payloadText(sendFollowUp.mock.calls[0]![0]);
		expect(followUpText.length).toBeLessThanOrEqual(4_000);
		expect(followUpText).toContain('-# (메모리 업데이트됨)');
		expect(releaseChatAbort).toHaveBeenCalledWith('cancel-1');
	});
});
