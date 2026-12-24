import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: vi.fn(), confirm: vi.fn(), container: { db: {}, logger: {} } }));
vi.mock('@sapphire/framework', () => ({ container: mocks.container, UserError: class extends Error {} }));
vi.mock('../../../lib/componentSession.ts', () => ({ createComponentSession: mocks.session }));
vi.mock('../../../lib/confirmation.ts', () => ({ confirmInFollowUp: mocks.confirm }));
vi.mock('../application/userDataService.ts', () => ({
	summarizeUserData: async () => ({}),
	purgeUserData: vi.fn(),
	deleteAccountData: vi.fn()
}));

import { privacyId } from './customIds.ts';
import { openPrivacyPanel, showPrivacyPanel } from './privacyPanel.ts';

const OPENED = { id: '400000000000000002' };
const interactionWith = () => ({ user: { id: '1' }, followUp: vi.fn(async () => OPENED), editReply: vi.fn(async () => OPENED) });

/** 화면에서 지우기 버튼을 눌러 확인까지 마쳐요. */
async function erase() {
	mocks.confirm.mockResolvedValue({ confirmed: true, finish: vi.fn() });
	const { onCollect } = mocks.session.mock.lastCall![1];
	await onCollect({ customId: privacyId.encode('settings'), deferUpdate: vi.fn() }, { settled: false });
}

describe('내 정보 화면', () => {
	beforeEach(() => vi.clearAllMocks());

	it('도움말에서 열면 새 메시지로 보내고, 지운 뒤에도 그 메시지만 고쳐요', async () => {
		const interaction = interactionWith();
		await openPrivacyPanel(interaction as never);
		expect(interaction.followUp).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] })
		);
		expect(interaction.editReply).not.toHaveBeenCalled();
		await erase();
		expect(interaction.editReply).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: OPENED.id }));
	});

	it('새 메시지로 연 화면이 만료되면 도움말이 아니라 그 메시지를 닫아요', async () => {
		const interaction = interactionWith();
		await openPrivacyPanel(interaction as never);
		await mocks.session.mock.lastCall![1].onTimeout();
		expect(interaction.editReply).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: OPENED.id }));
	});

	it('명령으로 열면 자기 답장에 띄워요', async () => {
		const interaction = interactionWith();
		await showPrivacyPanel(interaction as never);
		expect(interaction.editReply).toHaveBeenCalledOnce();
		expect(interaction.followUp).not.toHaveBeenCalled();
	});
});
