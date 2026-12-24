import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { assertDiceRange, DEFAULT_DICE, DICE_LIMITS, parseDiceFormula, type DiceRoll } from '../../application/dice.ts';
import { postDiceCard } from '../diceCard.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'dice',
	description: 'Roll dice (default 1d6; set count, sides, and modifier via options).',
	fullCategory: ['게임']
})
export class DiceCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '주사위' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '주사위를 굴려요. 기본은 1d6이고, 개수, 면, 보정을 옵션으로 지정할 수 있어요.' })
				.addIntegerOption((option) =>
					option
						.setName('count')
						.setNameLocalizations({ ko: '개수' })
						.setDescription('Number of dice to roll (1-20).')
						.setDescriptionLocalizations({ ko: `굴릴 주사위 개수 (1~${DICE_LIMITS.count})` })
						.setMinValue(1)
						.setMaxValue(DICE_LIMITS.count)
						.setRequired(false)
				)
				.addIntegerOption((option) =>
					option
						.setName('sides')
						.setNameLocalizations({ ko: '면' })
						.setDescription('Faces per die (2-1000).')
						.setDescriptionLocalizations({ ko: `주사위 면 수 (2~${DICE_LIMITS.sides}, 기본 6)` })
						.setMinValue(2)
						.setMaxValue(DICE_LIMITS.sides)
						.setRequired(false)
				)
				.addIntegerOption((option) =>
					option
						.setName('modifier')
						.setNameLocalizations({ ko: '보정' })
						.setDescription('Added to the total (e.g. -2).')
						.setDescriptionLocalizations({ ko: '합계에 더할 보정값 (예: -2)' })
						.setMinValue(-DICE_LIMITS.modifier)
						.setMaxValue(DICE_LIMITS.modifier)
						.setRequired(false)
				)
				.addStringOption((option) =>
					option
						.setName('formula')
						.setNameLocalizations({ ko: '식' })
						.setDescription('Dice formula (e.g. 2d20+3, d20). Overrides count/sides/modifier.')
						.setDescriptionLocalizations({ ko: '주사위식 (예: 2d20+3, d20). 지정하면 개수, 면, 보정보다 우선해요.' })
						.setRequired(false)
				);
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await postDiceCard(interaction, this.resolveRoll(interaction));
	}

	private resolveRoll({ options }: ChatInputCommandInteraction): DiceRoll {
		const formula = options.getString('formula')?.trim();
		if (formula) return parseDiceFormula(formula);
		return assertDiceRange({
			count: options.getInteger('count') ?? DEFAULT_DICE.count,
			sides: options.getInteger('sides') ?? DEFAULT_DICE.sides,
			modifier: options.getInteger('modifier') ?? DEFAULT_DICE.modifier
		});
	}
}
