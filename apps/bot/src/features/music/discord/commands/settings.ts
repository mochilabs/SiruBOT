import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction, PermissionFlagsBits } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { openSettingsPanel } from '../openSettingsPanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'settings',
	description: "Manage this server's bot settings.",
	fullCategory: ['일반'],
	preconditions: ['ManageGuild']
})
export class SettingsCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.settings })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '음악, 채널, AI 채팅, 읽어주기, 역할 패널, 티켓을 이 서버에 맞게 바꿔요.' })
				.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new UserError({
				identifier: 'settings_not_in_guild',
				message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
				context: { ephemeral: true }
			});
		}

		await openSettingsPanel(interaction);
	}
}
