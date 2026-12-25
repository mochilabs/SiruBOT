import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openFortune } from '../fortunePanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'horoscope',
	description: "Check today's zodiac horoscope.",
	fullCategory: ['게임']
})
export class HoroscopeCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.horoscope })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '등록한 생일로 오늘의 별자리 운세를 보여줘요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openFortune(interaction);
	}
}
