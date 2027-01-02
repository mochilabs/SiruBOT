import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';

const mocks = vi.hoisted(() => ({
	confirm: vi.fn(),
	finish: vi.fn(),
	giveaways: { find: vi.fn(), listForAutocomplete: vi.fn(), endNow: vi.fn(), cancel: vi.fn(), reroll: vi.fn(), start: vi.fn() }
}));
vi.mock('../../../../lib/confirmation.ts', () => ({ confirmInFollowUp: mocks.confirm }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		public container = { giveaways: mocks.giveaways };
	},
	InteractionHandlerTypes: { MessageComponent: 'component' },
	container: { giveaways: mocks.giveaways }
}));

import { GiveawayManageHandler } from './giveawayManage.ts';

const running = {
	id: 'g1',
	prize: '선물',
	status: 'running',
	winnerCount: 1,
	entryCount: 3,
	winnerIds: [],
	conditions: [],
	channelId: '111111111111111111',
	endsAt: new Date(),
	endedAt: null
};

function setup({ manager = true, count = '2' } = {}) {
	const submitted = {
		guildId: 'guild',
		memberPermissions: { has: () => manager },
		reply: vi.fn(),
		deferUpdate: vi.fn(),
		editReply: vi.fn(),
		fields: { getTextInputValue: () => count }
	};
	const interaction = {
		guildId: 'guild',
		channelId: '111111111111111111',
		user: { id: 'user' },
		memberPermissions: { has: () => manager },
		deferUpdate: vi.fn(),
		editReply: vi.fn(),
		showModal: vi.fn(),
		awaitModalSubmit: vi.fn(async () => submitted)
	};
	const handler = new (GiveawayManageHandler as unknown as new () => GiveawayManageHandler)();
	const run = (id: Parameters<GiveawayManageHandler['run']>[1]) => handler.run(interaction as never, id);
	return { interaction, submitted, run };
}
const shown = (surface: { editReply: ReturnType<typeof vi.fn> }) => JSON.stringify(surface.editReply.mock.lastCall![0].components[0].toJSON());

describe('나눔 관리 버튼', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.confirm.mockResolvedValue({ confirmed: true, finish: mocks.finish });
		mocks.giveaways.listForAutocomplete.mockResolvedValue([]);
		mocks.giveaways.find.mockResolvedValue(running);
		mocks.giveaways.endNow.mockResolvedValue('ended');
	});

	it('화면을 연 뒤 권한이 없어졌으면 막아요', async () => {
		await expect(setup({ manager: false }).run({ action: 'end', id: 'g1' })).rejects.toBeInstanceOf(AppError);
		expect(mocks.giveaways.endNow).not.toHaveBeenCalled();
	});

	it('확인해야 마감하고 목록으로 돌아가요', async () => {
		const { interaction, run } = setup();
		await run({ action: 'end', id: 'g1' });
		expect(mocks.giveaways.endNow).toHaveBeenCalledExactlyOnceWith('guild', 'g1');
		expect(shown(interaction)).toContain('나눔 관리');
	});

	it('그대로 두면 마감하지 않아요', async () => {
		mocks.confirm.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		await setup().run({ action: 'end', id: 'g1' });
		expect(mocks.giveaways.endNow).not.toHaveBeenCalled();
	});

	it('이미 끝난 나눔은 묻지 않고 알려요', async () => {
		mocks.giveaways.find.mockResolvedValue({ ...running, status: 'ended' });
		const { interaction, run } = setup();
		await run({ action: 'cancel', id: 'g1' });
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(shown(interaction)).toContain('이미 지워졌거나 끝난 나눔이에요');
	});

	it('입력창에 쓴 수만큼 다시 뽑고, 실패하면 이유를 보여줘요', async () => {
		mocks.giveaways.find.mockResolvedValue({ ...running, status: 'ended' });
		mocks.giveaways.reroll
			.mockResolvedValueOnce({ winnerIds: ['a', 'b'] })
			.mockRejectedValueOnce(new AppError('conflict', '새로 뽑을 수 있는 참여자가 없어요.'));
		const first = setup();
		await first.run({ action: 'reroll', id: 'g1' });
		expect(mocks.giveaways.reroll).toHaveBeenCalledWith('guild', 'g1', 2);
		expect(shown(first.submitted)).toContain('새 당첨자 2명');
		const second = setup();
		await second.run({ action: 'reroll', id: 'g1' });
		expect(shown(second.submitted)).toContain('새로 뽑을 수 있는 참여자가 없어요');
	});
});
