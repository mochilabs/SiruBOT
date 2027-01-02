import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, type ChatInputCommandInteraction } from 'discord.js';
import { openDebugCode } from '../openDebugCode.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'debug',
	description: 'Make a code that helps the bot developer look into a bug.',
	fullCategory: ['일반']
})
export class DebugCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.debug })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '버그를 알려 줄 때 함께 보낼 코드를 만들어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openDebugCode(interaction);
	}
}
