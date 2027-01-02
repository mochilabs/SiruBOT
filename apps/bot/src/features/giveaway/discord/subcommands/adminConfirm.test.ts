import { beforeEach, describe, expect, it, vi } from 'vitest';

const confirmAction = vi.hoisted(() => vi.fn());
const giveaways = vi.hoisted(() => ({
	endNow: vi.fn(async () => 'ended'),
	cancel: vi.fn(async () => 'cancelled'),
	reroll: vi.fn(async () => ({ winnerIds: ['a'] }))
}));
vi.mock('../../../../lib/confirmation.ts', () => ({ confirmAction }));
vi.mock('@sapphire/framework', () => ({ container: { giveaways } }));

import * as cancel from './cancel.ts';
import * as end from './end.ts';
import * as reroll from './reroll.ts';

function makeInteraction() {
	return {
		guildId: 'g1',
		deferReply: vi.fn(),
		editReply: vi.fn(),
		options: { getString: () => 'gw1', getInteger: () => null }
	} as never;
}

beforeEach(() => vi.clearAllMocks());

describe('나눔 종료·취소·다시뽑기 확인', () => {
	it.each([
		['end', end.run, giveaways.endNow],
		['cancel', cancel.run, giveaways.cancel],
		['reroll', reroll.run, giveaways.reroll]
	] as const)('%s는 아니요를 누르면 실행하지 않아요', async (_name, run, action) => {
		confirmAction.mockResolvedValue(false);
		await run(makeInteraction());
		expect(action).not.toHaveBeenCalled();
	});

	it.each([
		['end', end.run, giveaways.endNow],
		['cancel', cancel.run, giveaways.cancel],
		['reroll', reroll.run, giveaways.reroll]
	] as const)('%s는 예를 누르면 실행해요', async (_name, run, action) => {
		confirmAction.mockResolvedValue(true);
		await run(makeInteraction());
		expect(action).toHaveBeenCalledTimes(1);
	});
});
