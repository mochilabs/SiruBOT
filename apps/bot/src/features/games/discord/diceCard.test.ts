import { ButtonStyle } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../lib/appError.ts';
import { createDiceTables } from '../application/diceTables.ts';

const mocks = vi.hoisted(() => ({ container: {} as Record<string, unknown> }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		public container = mocks.container;
		public some = (value: unknown) => ({ value });
		public none = () => ({ value: null });
	},
	InteractionHandlerTypes: { MessageComponent: 'component', ModalSubmit: 'modal' },
	UserError: class extends Error {},
	container: mocks.container
}));

import { gameId } from './customIds.ts';
import { openGamePicker } from './gamePicker.ts';
import { GameFormsHandler } from './interaction-handlers/gameForms.ts';
import GamesHandler from './interaction-handlers/games.ts';
import { addDiceRoll, diceCard, diceFormulaModal, DICE_LINES_MAX, readDiceLines } from './views/dice.ts';

const MINJI = '111111111111111111';
const JUNHO = '222222222222222222';
const ROLL = { count: 2, sides: 6, modifier: 3 };

type Card = ReturnType<typeof diceCard>;
const linesOf = (card: Card) => readDiceLines(card.components);
const json = (card: { components: readonly { toJSON(): unknown }[] }) => JSON.stringify(card.components[0]!.toJSON());
const idsOf = (card: Card) => [...json(card).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);

function press(userId: string, card: Card | null, formula = '') {
	return {
		user: { id: userId },
		guildId: 'guild',
		message: card && { id: 'card', components: card.components },
		reply: vi.fn(),
		deferUpdate: vi.fn(),
		editReply: vi.fn(async (_card: Card) => undefined),
		showModal: vi.fn(),
		fields: { getTextInputValue: () => formula }
	};
}

const buttons = new (GamesHandler as unknown as new (...args: unknown[]) => GamesHandler)({}, {});
const forms = new (GameFormsHandler as unknown as new () => GameFormsHandler)();

const click = (interaction: ReturnType<typeof press>, customId: string) => buttons.run(interaction as never, gameId.decode(customId)!);
const submit = async (interaction: ReturnType<typeof press>, customId: string) => {
	const parsed = forms.parse({ customId } as never) as unknown as { value: never };
	expect(parsed.value).not.toBeNull();
	await forms.run(interaction as never, parsed.value);
};

describe('주사위 카드', () => {
	beforeEach(() => {
		mocks.container.diceTables = createDiceTables();
	});

	const started = () => diceCard(addDiceRoll({ roll: ROLL, lines: [] }, MINJI, ROLL));

	it('다른 사람이 동시에 굴려도 같은 카드에 모두 쌓여요', async () => {
		const card = started();
		const presses = [JUNHO, MINJI, JUNHO].map((id) => press(id, card));
		await Promise.all(presses.map((interaction) => click(interaction, idsOf(card)[0]!)));
		const last = presses.flatMap((interaction) => interaction.editReply.mock.calls).at(-1)![0];
		expect(linesOf(last).map((line) => /^<@(\d+)>/.exec(line)![1])).toEqual([MINJI, JUNHO, MINJI, JUNHO]);
		expect(last.allowedMentions).toEqual({ parse: [] });
		expect(presses.every((interaction) => interaction.deferUpdate.mock.calls.length === 1)).toBe(true);
	});

	it('봇을 다시 켜도 메시지에 있던 결과를 이어요', async () => {
		const card = started();
		mocks.container.diceTables = createDiceTables();
		const interaction = press(JUNHO, card);
		await click(interaction, idsOf(card)[0]!);
		const next = linesOf(interaction.editReply.mock.calls[0]![0]);
		expect(next[0]).toBe(linesOf(card)[0]);
		expect(next).toHaveLength(2);
	});

	it('가장 긴 결과가 쌓여도 줄 수와 글자 수를 지켜요', () => {
		const biggest = { count: 20, sides: 1000, modifier: -100 };
		let table = { roll: biggest, lines: [] as readonly string[] };
		for (let i = 0; i < DICE_LINES_MAX * 3; i++) table = addDiceRoll(table, '12345678901234567890', biggest);
		expect(table.lines).toHaveLength(DICE_LINES_MAX);
		expect(table.lines.join('\n').length).toBeLessThan(3_500);
		expect(linesOf(diceCard(table))).toEqual(table.lines);
		for (const id of [...idsOf(diceCard(table)), diceFormulaModal(biggest).toJSON().custom_id]) {
			expect(gameId.decode(id)).toMatchObject({ count: 20, sides: 1000, modifier: 0 });
		}
	});

	it('버튼은 한 줄이고 파란 버튼은 하나예요', () => {
		const rows = started()
			.components[0]!.toJSON()
			.components.filter((component) => component.type === 1);
		expect(rows).toHaveLength(1);
		const styles = rows[0]!.components.map((component) => ('style' in component ? component.style : null));
		expect(styles).toEqual([ButtonStyle.Primary, ButtonStyle.Secondary]);
	});

	it('눈을 바꾸면 앞 결과를 남기고 새 눈으로 굴려요', async () => {
		const card = started();
		const opened = press(JUNHO, card);
		await click(opened, idsOf(card)[1]!);
		const formId = opened.showModal.mock.calls[0]![0].toJSON().custom_id;

		const interaction = press(JUNHO, card, '1d100');
		await submit(interaction, formId);
		const changed = interaction.editReply.mock.calls[0]![0];
		expect(linesOf(changed)).toEqual([linesOf(card)[0], '-# 여기부터 1d100', expect.stringContaining(JUNHO)]);
		expect(gameId.decode(idsOf(changed)[0]!)).toMatchObject({ count: 1, sides: 100 });

		const stale = press(MINJI, card);
		await click(stale, idsOf(card)[0]!);
		expect(gameId.decode(idsOf(stale.editReply.mock.calls[0]![0])[0]!)).toMatchObject({ count: 1, sides: 100 });
	});

	it('잘못 쓴 식은 카드를 건드리지 않아요', async () => {
		const card = started();
		const interaction = press(JUNHO, card, '99d6');
		await expect(submit(interaction, diceFormulaModal(ROLL).toJSON().custom_id)).rejects.toBeInstanceOf(AppError);
		expect(interaction.deferUpdate).not.toHaveBeenCalled();
	});

	it('예전 카드의 다시 굴리기는 이제 누구나 눌러요', async () => {
		const interaction = press(JUNHO, null);
		const old = { id: 'old', components: [{ toJSON: () => ({ type: 17, components: [{ type: 10, content: '옛 결과' }] }) }] };
		await click({ ...interaction, message: old } as never, gameId.encode('diceAgain', { count: 1, sides: 6, modifier: 100, userId: MINJI }));
		expect(linesOf(interaction.editReply.mock.calls[0]![0])).toEqual([expect.stringContaining(JUNHO)]);
	});
});

describe('게임 고르기', () => {
	it('나만 보이게 열고, 버튼마다 핸들러가 있어요', async () => {
		const opener = { deferred: false, replied: false, reply: vi.fn(), followUp: vi.fn() };
		await openGamePicker(opener as never);
		const picker = opener.reply.mock.calls[0]![0];
		expect(picker.flags).toContain(64);
		expect(idsOf(picker).map((id) => gameId.decode(id)?.action)).toEqual(['diceOpen', 'rpsAgain', 'guessStart']);
	});

	it('이미 답한 상호작용에서는 새 메시지로 열어요', async () => {
		const opener = { deferred: false, replied: true, reply: vi.fn(), followUp: vi.fn() };
		await openGamePicker(opener as never);
		expect(opener.reply).not.toHaveBeenCalled();
		expect(opener.followUp).toHaveBeenCalledOnce();
	});

	it('주사위를 고르면 고르기 화면은 두고 채널에 새 카드를 올려요', async () => {
		const interaction = press(MINJI, null);
		await click(interaction, gameId.encode('diceOpen'));
		const card = interaction.reply.mock.calls[0]![0];
		expect(card.flags & 64).toBe(0);
		expect(linesOf(card)).toHaveLength(1);
		expect(interaction.deferUpdate).not.toHaveBeenCalled();
	});
});
