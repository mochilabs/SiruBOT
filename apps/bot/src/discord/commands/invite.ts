import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openBotInfo } from '../help/botInfoScreen.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'invite',
	description: 'Show the bot invite link.',
	fullCategory: ['일반']
})
export class InviteCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '초대' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '봇 초대 링크를 보여줘요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await openBotInfo(interaction);
	}
}
