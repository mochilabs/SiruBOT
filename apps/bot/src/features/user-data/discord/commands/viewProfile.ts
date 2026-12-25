import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { CONTEXT_MENU_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationCommandType, ApplicationIntegrationType, MessageFlags, type UserContextMenuCommandInteraction } from 'discord.js';
import { showProfileCard } from '../profilePanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'View Profile',
	description: "View this member's profile card.",
	fullCategory: ['일반']
})
export class ViewProfileCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerContextMenuCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName('View Profile')
				.setNameLocalizations({ ko: CONTEXT_MENU_NAMES['View Profile'] })
				.setType(ApplicationCommandType.User)
		);
	}

	public override async contextMenuRun(interaction: UserContextMenuCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showProfileCard(interaction, interaction.targetUser);
	}
}
