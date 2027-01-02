import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openHelp } from '../help/helpScreen.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'help',
	description: 'Pick what you want to do and start right away.',
	fullCategory: ['일반']
})
export class HelpCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.help })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '하고 싶은 일을 골라 바로 시작해요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openHelp(interaction);
	}
}
