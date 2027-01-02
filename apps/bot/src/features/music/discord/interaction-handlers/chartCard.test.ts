import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetchChart: vi.fn(), playChart: vi.fn(), assertMusicChannel: vi.fn() }));

vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		container = { crawler: { fetchChart: mocks.fetchChart } };
		some = (value: unknown) => value;
		none = () => null;
	},
	InteractionHandlerTypes: { MessageComponent: 'message-component' },
	container: {}
}));
vi.mock('../utils/playChart.ts', () => ({ playChart: mocks.playChart }));
vi.mock('../utils/playGate.ts', () => ({ assertMusicChannel: mocks.assertMusicChannel }));
vi.mock('../utils/nodeGate.ts', () => ({ assertNodeAvailable: vi.fn() }));

import { chartView } from '../views/chart.ts';
import ChartCardHandler from './chartCard.ts';

const chart = (id: 'melon' | 'genie') => ({
	id,
	fetchedAt: 1_000,
	entries: Array.from({ length: 100 }, (_, index) => ({ rank: index + 1, title: `${id} ${index + 1}`, artist: '가수' }))
});
const customIds = (id: 'melon' | 'genie') =>
	[...JSON.stringify(chartView(chart(id)).toJSON()).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);

function press(customId: string, { userId = 'opener', values }: { userId?: string; values?: string[] } = {}) {
	return {
		customId,
		values,
		user: { id: userId, toString: () => `<@${userId}>` },
		message: { id: 'card', interactionMetadata: { user: { id: 'opener' } } },
		inCachedGuild: () => true,
		isStringSelectMenu: () => values !== undefined,
		reply: vi.fn(),
		deferUpdate: vi.fn(),
		editReply: vi.fn(),
		followUp: vi.fn()
	};
}

async function handle(interaction: ReturnType<typeof press>, handler = new ChartCardHandler({} as never, {} as never)) {
	const action = handler.parse(interaction as never) as never;
	expect(action).not.toBeNull();
	await handler.run(interaction as never, action);
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.fetchChart.mockImplementation(async (id: 'melon' | 'genie') => chart(id));
	mocks.playChart.mockImplementation(async (_context: unknown, entries: unknown[]) => entries.length);
});

describe('차트 카드', () => {
	it('올린 사람이 아니어도 카드에 보이는 차트를 재생하고, 카드는 그대로 둬요', async () => {
		const interaction = press(customIds('genie')[1]!, { userId: 'other' });
		await handle(interaction);
		expect(mocks.fetchChart).toHaveBeenCalledWith('genie');
		expect(mocks.playChart.mock.calls[0]![1]).toHaveLength(10);
		expect(interaction.editReply).not.toHaveBeenCalled();
		const sent = interaction.followUp.mock.calls[0]![0];
		expect(JSON.stringify(sent.components)).toContain('10곡');
		expect(sent.allowedMentions).toEqual({ parse: [] });
	});

	it('채널 제한에 걸리면 재생하지 않아요', async () => {
		mocks.assertMusicChannel.mockRejectedValue(new Error('막힌 채널'));
		await expect(handle(press(customIds('melon')[1]!))).rejects.toThrow('막힌 채널');
		expect(mocks.playChart).not.toHaveBeenCalled();
	});

	it('같은 사람이 빠르게 두 번 눌러도 한 번만 넣어요', async () => {
		const handler = new ChartCardHandler({} as never, {} as never);
		const id = customIds('melon')[1]!;
		await Promise.all([handle(press(id), handler), handle(press(id), handler)]);
		expect(mocks.playChart).toHaveBeenCalledTimes(1);
	});

	it('차트는 올린 사람만 바꿔요', async () => {
		const pick = customIds('melon')[0]!;
		const other = press(pick, { userId: 'other', values: ['genie'] });
		await handle(other);
		expect(other.reply.mock.calls[0]![0].flags).toContain(MessageFlags.Ephemeral);
		expect(mocks.fetchChart).not.toHaveBeenCalled();

		const opener = press(pick, { values: ['genie'] });
		await handle(opener);
		expect(JSON.stringify(opener.editReply.mock.calls[0]![0].components)).toContain('genie 1');
		expect(mocks.playChart).not.toHaveBeenCalled();
	});
});
