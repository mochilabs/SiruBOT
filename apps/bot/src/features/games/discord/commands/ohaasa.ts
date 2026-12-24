import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { getZodiacFromDate, ZODIAC_CHOICES } from '../../application/ohaasaService.ts';
import { openFortune } from '../fortunePanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'ohaasa',
	description: "Today's zodiac horoscope from TV Asahi (Ohaasa).",
	fullCategory: ['게임']
})
export class OhaasaCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '오하아사' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '일본 아사히 방송의 오늘 별자리 운세를 확인해요.' })
				.addStringOption((option) =>
					option
						.setName('zodiac')
						.setNameLocalizations({ ko: '별자리' })
						.setDescription('Zodiac sign')
						.setDescriptionLocalizations({ ko: '조회할 별자리 (미지정 시 오늘의 TOP 3)' })
						.setChoices(
							ZODIAC_CHOICES.map((item) => ({
								name: `${item.en} (${item.jp})`,
								name_localizations: { ko: `${item.ko} (${item.jp})` },
								value: item.code
							}))
						)
				)
				.addIntegerOption((option) =>
					option
						.setName('birth_month')
						.setNameLocalizations({ ko: '생일월' })
						.setDescription('Birth month')
						.setDescriptionLocalizations({ ko: '생일 월 (1~12). 별자리 지정 시 무시돼요.' })
						.setMinValue(1)
						.setMaxValue(12)
				)
				.addIntegerOption((option) =>
					option
						.setName('birth_day')
						.setNameLocalizations({ ko: '생일일' })
						.setDescription('Birth day')
						.setDescriptionLocalizations({ ko: '생일 일 (1~31). 별자리 지정 시 무시돼요.' })
						.setMinValue(1)
						.setMaxValue(31)
				);
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const birthMonth = interaction.options.getInteger('birth_month');
		const birthDay = interaction.options.getInteger('birth_day');
		let pick = interaction.options.getString('zodiac');
		if (!pick && birthMonth != null && birthDay != null) {
			pick = getZodiacFromDate(birthMonth, birthDay);
			if (!pick) {
				throw new UserError({
					identifier: 'ohaasa_invalid_birthdate',
					message: `${emoji('error')} 해당 생일에 맞는 별자리를 찾을 수 없어요.`,
					context: { ephemeral: true }
				});
			}
		}
		await openFortune(interaction, pick);
	}
}
