import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { gameId } from '../customIds.ts';
import { textContainer } from './textContainer.ts';

export const DICE_MODIFIER_OFFSET = 100;

export interface DiceRoll {
	count: number;
	sides: number;
	modifier: number;
}

export function rollDice(roll: DiceRoll): number[] {
	return Array.from({ length: roll.count }, () => Math.floor(Math.random() * roll.sides) + 1);
}

export function diceResultView(roll: DiceRoll, rolls: number[], user: { id: string; displayName: string }) {
	const total = rolls.reduce((acc, value) => acc + value, 0) + roll.modifier;
	const modifierText = roll.modifier === 0 ? '' : ` ${roll.modifier > 0 ? '+' : '−'} ${Math.abs(roll.modifier)}`;
	const formula = `${roll.count}d${roll.sides}${roll.modifier === 0 ? '' : `${roll.modifier > 0 ? '+' : '-'}${Math.abs(roll.modifier)}`}`;
	return textContainer([
		`### ${emoji('dice')} 주사위 굴림`,
		`**${formula}** → \`${rolls.join(' + ')}\`${modifierText} = **${total}**`,
		`-# ${user.displayName} 님이 굴렸어요.`
	]).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(gameId.encode('diceAgain', { ...roll, modifier: roll.modifier + DICE_MODIFIER_OFFSET, userId: user.id }))
				.setLabel('다시 굴리기')
				.setEmoji(emoji('dice'))
				.setStyle(ButtonStyle.Secondary)
		)
	);
}
