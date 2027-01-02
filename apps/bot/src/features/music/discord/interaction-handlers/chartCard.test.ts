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

import { chartId } from '../customIds.ts';
import { chartSongValue, chartView } from '../views/chart.ts';
import ChartCardHandler from './chartCard.ts';

const chart = (id: 'melon' | 'genie') => ({
	id,
	fetchedAt: 1_000,
	entries: Array.from({ length: 100 }, (_, index) => ({
		rank: index + 1,
		title: `${id} ${index + 1}`,
		artist: '가수',
		artworkUrl: `https://img.example/${index + 1}.jpg`
	}))
});
const idOf = (id: 'melon' | 'genie', action: string) =>
	[...JSON.stringify(chartView(chart(id)).toJSON()).matchAll(/"custom_id":"([^"]+)"/g)]
		.map((match) => match[1]!)
		.filter((customId) => chartId.decode(customId)?.action === action)
		.at(action === 'page' ? 1 : 0)!;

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
		const interaction = press(idOf('genie', 'play'), { userId: 'other' });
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
		await expect(handle(press(idOf('melon', 'play')))).rejects.toThrow('막힌 채널');
		expect(mocks.playChart).not.toHaveBeenCalled();
	});

	it('같은 사람이 빠르게 두 번 눌러도 한 번만 넣어요', async () => {
		const handler = new ChartCardHandler({} as never, {} as never);
		const id = idOf('melon', 'play');
		await Promise.all([handle(press(id), handler), handle(press(id), handler)]);
		expect(mocks.playChart).toHaveBeenCalledTimes(1);
	});

	it('차트는 올린 사람만 바꿔요', async () => {
		const pick = idOf('melon', 'pick');
		const other = press(pick, { userId: 'other', values: ['genie'] });
		await handle(other);
		expect(other.reply.mock.calls[0]![0].flags).toContain(MessageFlags.Ephemeral);
		expect(mocks.fetchChart).not.toHaveBeenCalled();

		const opener = press(pick, { values: ['genie'] });
		await handle(opener);
		expect(JSON.stringify(opener.editReply.mock.calls[0]![0].components)).toContain('genie 1');
		expect(mocks.playChart).not.toHaveBeenCalled();
	});

	it('쪽을 넘기면 다음 10곡이 보이고, 그림은 1위 곡 그대로예요', async () => {
		const other = press(idOf('melon', 'page'), { userId: 'other' });
		await handle(other);
		expect(other.reply).toHaveBeenCalled();
		expect(other.editReply).not.toHaveBeenCalled();

		const opener = press(idOf('melon', 'page'));
		await handle(opener);
		const shown = JSON.stringify(opener.editReply.mock.calls[0]![0].components);
		expect(shown).toContain('**melon 11**');
		expect(shown).toContain('**melon 20**');
		expect(shown).not.toContain('**melon 10**');
		expect(shown).toContain('2/10쪽');
		expect(shown).toContain('https://img.example/1.jpg');
	});

	it('고른 한 곡만 재생하고, 차트에서 빠진 곡이면 알려요', async () => {
		const entry = chart('melon').entries[11]!;
		const interaction = press(idOf('melon', 'song'), { userId: 'other', values: [chartSongValue(entry)] });
		await handle(interaction);
		expect(mocks.playChart.mock.calls[0]![1]).toEqual([entry]);
		expect(JSON.stringify(interaction.followUp.mock.calls[0]![0].components)).toContain('**melon 12**');

		await expect(handle(press(idOf('melon', 'song'), { values: ['gone'] }))).rejects.toThrow('빠진 곡');
		expect(mocks.playChart).toHaveBeenCalledTimes(1);
	});

	it('마지막 쪽까지 메시지 한도를 넘지 않아요', () => {
		const long = chart('melon').entries.map((entry) => ({ ...entry, title: '*'.repeat(300), artist: `${'*'.repeat(295)}${entry.rank}` }));
		for (let page = 1; page <= 10; page++) {
			const text = [...JSON.stringify(chartView({ ...chart('melon'), entries: long }, page).toJSON()).matchAll(/"content":"([^"]+)"/g)];
			expect(text.map((match) => match[1]).join('').length).toBeLessThan(4_000);
		}
	});
});
