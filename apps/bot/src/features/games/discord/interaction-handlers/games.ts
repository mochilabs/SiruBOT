import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle, type ButtonInteraction } from 'discord.js';
import { randomUUID } from 'node:crypto';
import { playGuess, startGuessGame } from '../guessFlow.ts';
import { DICE_MODIFIER_OFFSET, diceResultView, rollDice } from '../views/dice.ts';
import { rpsChoiceView, rpsResultView } from '../views/rps.ts';
import type { GameRecords, GameResult } from '../../application/gameRecords.ts';
import { textContainer } from '../views/textContainer.ts';
import { gameId } from '../customIds.ts';

// outcome: 0=비김, 1=승, 2=패
async function resolveStreakLine(records: GameRecords, userId: string, outcome: number): Promise<string | null> {
	const before = await records.getRpsStats(userId);
	const result: GameResult = outcome === 1 ? 'win' : outcome === 2 ? 'loss' : 'draw';
	await records.recordGameResult(userId, 'rps', result);

	if (outcome === 1) {
		const streak = before.streak + 1;
		const best = Math.max(before.best, streak);
		return streak >= 2 ? `${emoji('fire')} **${streak}연승 중!** (최고 ${best}연승)` : null;
	}
	if (outcome === 2) {
		const broken = before.streak >= 2 ? `${emoji('broken_heart')} ${before.streak}연승이 끊겼어요 (최고 ${before.best}연승)` : null;
		return broken;
	}
	return before.streak >= 2 ? `${emoji('fist_bump')} ${before.streak}연승 유지 중 (최고 ${before.best}연승)` : null;
}

type GameButtonId = NonNullable<ReturnType<typeof gameId.decode>>;

export default class GamesInteractionHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.MessageComponent
		});
	}

	public override parse(interaction: ButtonInteraction) {
		const decoded = gameId.decode(interaction.customId);
		return decoded ? this.some(decoded) : this.none();
	}

	public override async run(interaction: ButtonInteraction<'cached'>, decoded: GameButtonId) {
		if (decoded.action === 'diceAgain') {
			if (interaction.user.id !== decoded.userId) {
				await interaction.reply({
					components: [textContainer([`${emoji('error')} 처음 굴린 분만 다시 굴릴 수 있어요. \`/주사위\`로 직접 굴려 주세요.`])],
					flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
				});
				return;
			}
			const roll = { count: decoded.count, sides: decoded.sides, modifier: decoded.modifier - DICE_MODIFIER_OFFSET };
			await interaction.update({
				components: [diceResultView(roll, rollDice(roll), interaction.user)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		if (decoded.action === 'guessStart') {
			await interaction.update({
				components: [startGuessGame(this.container.gameRecords, interaction.guildId, interaction.user)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		if (decoded.action === 'guessOpen') {
			await this.askGuess(interaction);
			return;
		}

		if (decoded.action === 'rpsAgain') {
			await interaction.deferUpdate();
			await interaction.editReply({
				components: [rpsChoiceView(interaction.user.displayName)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		if (decoded.action === 'rps') {
			await interaction.deferUpdate();

			const userPick = decoded.pick;
			if (!Number.isInteger(userPick) || userPick < 0 || userPick > 2) {
				await interaction.editReply({
					components: [
						textContainer([`${emoji('error')} 가위바위보 선택을 읽지 못했어요. 다시 골라 주세요.`]),
						rpsChoiceView(interaction.user.displayName)
					],
					flags: [MessageFlags.IsComponentsV2]
				});
				return;
			}

			const botPick = Math.floor(Math.random() * 3);
			const outcome = (userPick - botPick + 3) % 3;
			const streakLine = await resolveStreakLine(this.container.gameRecords, interaction.user.id, outcome);
			await interaction.editReply({
				components: [rpsResultView(interaction.user.displayName, userPick, botPick, streakLine)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}
	}

	private async askGuess(interaction: ButtonInteraction<'cached'>) {
		const modalId = gameId.encode('guessForm', { formId: randomUUID() });
		await interaction.showModal(
			new ModalBuilder()
				.setCustomId(modalId)
				.setTitle('숫자맞히기')
				.addComponents(
					new ActionRowBuilder<TextInputBuilder>().addComponents(
						new TextInputBuilder()
							.setCustomId('guess')
							.setLabel('1~100 사이 숫자')
							.setStyle(TextInputStyle.Short)
							.setMinLength(1)
							.setMaxLength(3)
							.setRequired(true)
					)
				)
		);
		const submit = await interaction
			.awaitModalSubmit({ time: 5 * 60_000, filter: (i) => i.customId === modalId && i.user.id === interaction.user.id })
			.catch(() => null);
		if (!submit) return;

		const guess = Number(submit.fields.getTextInputValue('guess').trim());
		if (!Number.isInteger(guess) || guess < 1 || guess > 100) {
			await submit.reply({ content: `${emoji('error')} 1~100 사이 숫자를 입력해 주세요.`, flags: [MessageFlags.Ephemeral] });
			return;
		}
		const outcome = await playGuess(this.container.gameRecords, interaction.guildId, interaction.user, guess);
		if (outcome.kind === 'no-session') {
			await submit.reply({
				content: `${emoji('error')} 진행 중인 게임이 없어요. \`/숫자맞히기 입력:시작\`으로 새로 시작해 주세요.`,
				flags: [MessageFlags.Ephemeral]
			});
			return;
		}
		const payload = { components: [outcome.view], flags: [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[] };
		if (submit.isFromMessage()) await submit.update(payload);
		else await submit.reply({ ...payload, flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] });
	}
}
