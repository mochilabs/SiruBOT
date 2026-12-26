import { container } from '@sapphire/framework';
import type { ButtonInteraction, ChatInputCommandInteraction, ModalSubmitInteraction } from 'discord.js';
import type { DiceRoll } from '../application/dice.ts';
import { addDiceRoll, diceCard, readDiceLines } from './views/dice.ts';

/** 채널에 새 주사위 카드를 올리고 첫 번째로 굴려요. */
export async function postDiceCard(interaction: ButtonInteraction | ChatInputCommandInteraction | ModalSubmitInteraction, roll: DiceRoll) {
	await interaction.reply(diceCard(addDiceRoll({ roll, lines: [] }, interaction.user.id, roll)));
}

/** 이미 있는 카드에 결과를 한 줄 더해요. `next`를 주면 그 눈으로 바꿔서 굴려요. */
export async function rollOnDiceCard(interaction: ButtonInteraction | ModalSubmitInteraction, shown: DiceRoll, next?: DiceRoll) {
	const { message } = interaction;
	if (!message) {
		await postDiceCard(interaction, next ?? shown);
		return;
	}
	await interaction.deferUpdate();
	await container.diceTables.change(
		message.id,
		() => ({ roll: shown, lines: readDiceLines(message.components) }),
		(table) => addDiceRoll(table, interaction.user.id, next ?? table.roll),
		(table) => interaction.editReply(diceCard(table))
	);
}
