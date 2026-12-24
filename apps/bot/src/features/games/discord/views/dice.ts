import { emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
	type APIMessageTopLevelComponent
} from 'discord.js';
import { formatDiceFormula, rollDice, type DiceRoll } from '../../application/dice.ts';
import type { DiceTable } from '../../application/diceTables.ts';
import { gameId } from '../customIds.ts';
import { textContainer } from './textContainer.ts';

const MODIFIER_OFFSET = 100;
const FORMULA_MAX_LENGTH = 20;

export const DICE_LINES_MAX = 10;
export const DICE_FORMULA_FIELD = 'formula';

export const toDiceFields = (roll: DiceRoll) => ({ ...roll, modifier: roll.modifier + MODIFIER_OFFSET });
export const fromDiceFields = ({ count, sides, modifier }: DiceRoll): DiceRoll => ({ count, sides, modifier: modifier - MODIFIER_OFFSET });

function resultLine(userId: string, roll: DiceRoll, values: number[]): string {
	const total = values.reduce((sum, value) => sum + value, roll.modifier);
	const modifier = roll.modifier === 0 ? '' : ` ${roll.modifier > 0 ? '+' : '-'} ${Math.abs(roll.modifier)}`;
	const steps = values.length > 1 || modifier ? `${values.join(' + ')}${modifier} = ` : '';
	return `<@${userId}>, ${steps}**${total}**`;
}

export function addDiceRoll(table: DiceTable, userId: string, roll: DiceRoll): DiceTable {
	const formula = formatDiceFormula(roll);
	const changed = table.lines.length > 0 && formula !== formatDiceFormula(table.roll);
	const added = [...(changed ? [`-# 여기부터 ${formula}`] : []), resultLine(userId, roll, rollDice(roll))];
	return { roll, lines: [...table.lines, ...added].slice(-DICE_LINES_MAX) };
}

export function diceCard({ roll, lines }: DiceTable) {
	const fields = toDiceFields(roll);
	const card = textContainer([`### ${emoji('dice')} ${formatDiceFormula(roll)}`]).addTextDisplayComponents((text) =>
		text.setContent(lines.join('\n'))
	);
	if (lines.length >= DICE_LINES_MAX) card.addTextDisplayComponents((text) => text.setContent('-# 최근 결과만 보여요.'));
	card.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(gameId.encode('diceRoll', fields))
				.setLabel('굴리기')
				.setEmoji(emoji('dice'))
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder().setCustomId(gameId.encode('diceEdit', fields)).setLabel('눈 바꾸기').setEmoji('✏️').setStyle(ButtonStyle.Secondary)
		)
	);
	return { components: [card], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
}

/** `diceCard`가 그린 결과 줄을 메시지에서 다시 읽어요. 봇을 다시 켜도 카드가 이어져요. */
export function readDiceLines(components: readonly { toJSON(): unknown }[]): string[] {
	const card = components[0]?.toJSON() as APIMessageTopLevelComponent | undefined;
	if (card?.type !== ComponentType.Container) return [];
	const results = card.components.filter((component) => component.type === ComponentType.TextDisplay)[1];
	return results ? results.content.split('\n') : [];
}

export function diceFormulaModal(roll: DiceRoll): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(gameId.encode('diceForm', toDiceFields(roll)))
		.setTitle('주사위 눈 바꾸기')
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('어떻게 굴릴까요?')
				.setTextInputComponent(
					new TextInputBuilder()
						.setCustomId(DICE_FORMULA_FIELD)
						.setStyle(TextInputStyle.Short)
						.setPlaceholder('예: 1d6, 2d6+3, 1d100')
						.setMaxLength(FORMULA_MAX_LENGTH)
				)
		);
}
