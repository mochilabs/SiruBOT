import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openBotInfo } from '../help/botInfoScreen.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'ping',
	description: 'Show gateway, Redis, and Lavalink latency.',
	fullCategory: ['일반']
})
export class PingCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setDescription(this.description)
				.setNameLocalizations({ ko: COMMAND_NAMES.ping })
				.setDescriptionLocalizations({ ko: '봇과 각 구간의 연결 상태를 보여줘요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openBotInfo(interaction, { ephemeral: false });
	}
}
