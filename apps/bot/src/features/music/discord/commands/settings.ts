import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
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
				.setNameLocalizations({ ko: '설정' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '음악, 믹서, 채널, AI 채팅 등 봇의 서버 설정을 관리해요.' })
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

		await openSettingsPanel(interaction, { ephemeral: false });
	}
}
