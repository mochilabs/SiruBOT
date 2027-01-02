import { ContainerBuilder, MessageFlags, type RepliableInteraction } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { sendInteractionError } from './componentErrors.ts';

function fakeInteraction(state: { deferred: boolean; replied: boolean; ephemeral: boolean | null }) {
	const calls: string[] = [];
	const method = (name: string) =>
		vi.fn(async () => {
			calls.push(name);
		});
	const mocks = {
		reply: method('reply'),
		editReply: method('editReply'),
		followUp: method('followUp'),
		deleteReply: method('deleteReply')
	};
	return { calls, mocks, interaction: { ...state, ...mocks } as unknown as RepliableInteraction };
}

const view = new ContainerBuilder();
const ephemeralPayload = expect.objectContaining({ flags: expect.arrayContaining([MessageFlags.Ephemeral]) });

describe('sendInteractionError', () => {
	it('아직 응답하지 않았으면 바로 답장해요', async () => {
		const { interaction, calls } = fakeInteraction({ deferred: false, replied: false, ephemeral: null });
		await sendInteractionError(interaction, view, true);
		expect(calls).toEqual(['reply']);
	});

	it.each([true, false])('deferUpdate 뒤에는 버튼이 달린 메시지를 건드리지 않아요 (ephemeral=%s)', async (ephemeral) => {
		const { interaction, calls } = fakeInteraction({ deferred: true, replied: false, ephemeral: null });
		await sendInteractionError(interaction, view, ephemeral);
		expect(calls).toEqual(['followUp']);
	});

	it('나만 보이는 대기 답장은 오류로 바꿔요', async () => {
		const { interaction, calls } = fakeInteraction({ deferred: true, replied: false, ephemeral: true });
		await sendInteractionError(interaction, view, true);
		expect(calls).toEqual(['editReply']);
	});

	it('공개 대기 답장은 지우고 개인 오류를 나만 보이게 보내요', async () => {
		const { interaction, calls, mocks } = fakeInteraction({ deferred: true, replied: false, ephemeral: false });
		await sendInteractionError(interaction, view, true);
		expect(calls).toEqual(['deleteReply', 'followUp']);
		expect(mocks.followUp).toHaveBeenCalledWith(ephemeralPayload);
	});

	it('공개 오류는 공개 대기 답장을 그대로 채워요', async () => {
		const { interaction, calls } = fakeInteraction({ deferred: true, replied: false, ephemeral: false });
		await sendInteractionError(interaction, view, false);
		expect(calls).toEqual(['editReply']);
	});

	it('이미 답장했으면 기존 답장을 두고 새로 보내요', async () => {
		const { interaction, calls } = fakeInteraction({ deferred: true, replied: true, ephemeral: false });
		await sendInteractionError(interaction, view, true);
		expect(calls).toEqual(['followUp']);
	});
});
