import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, type ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { assertCanManageGuild } from '../../../../lib/manageGuild.ts';
import { showAnnounceList } from '../announcePanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'announce',
	description: 'Open scheduled announcements to create or delete them.',
	fullCategory: ['일반']
})
export class AnnounceCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.announce })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '예약 공지 목록을 열어요. 새 공지를 예약하거나 지우는 것도 여기서 해요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new UserError({
				identifier: 'announce_not_in_guild',
				message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
				context: { ephemeral: true }
			});
		}
		assertCanManageGuild(interaction);
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showAnnounceList(interaction);
	}
}
