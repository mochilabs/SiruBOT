import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, type ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { showPrivacyPanel } from '../privacyPanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'privacy',
	description: 'View or delete the data I store about you.',
	fullCategory: ['일반']
})
export class PrivacyCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.privacy })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '저장된 내 정보를 보고 지워요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showPrivacyPanel(interaction);
	}
}
