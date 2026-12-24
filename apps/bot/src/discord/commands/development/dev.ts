import { ApplyOptions } from '@sapphire/decorators';
import { Command, RegisterBehavior } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { getConfig } from '../../../lib/config.ts';
import { openDeveloperMenu } from '../../developer/developerMenu.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'dev',
	description: 'Open the developer menu (bot owner only).',
	fullCategory: ['개발'],
	preconditions: ['OwnerOnly']
})
export class DevCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand(
			(builder) =>
				builder
					.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
					.setName(this.name)
					.setNameLocalizations({ ko: COMMAND_NAMES.dev })
					.setDescription(this.description)
					.setDescriptionLocalizations({ ko: '개발자 메뉴를 열어요. (봇 소유자 전용)' }),
			{ guildIds: [...getConfig().discord.devGuildIds], behaviorWhenNotIdentical: RegisterBehavior.Overwrite }
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await openDeveloperMenu(interaction);
	}
}
