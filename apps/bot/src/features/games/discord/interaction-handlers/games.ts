import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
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
}
