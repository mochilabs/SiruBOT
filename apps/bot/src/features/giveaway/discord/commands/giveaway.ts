import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, type ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { assertCanManageGuild } from '../../../../lib/manageGuild.ts';
import { showGiveawayList } from '../giveawayPanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'giveaway',
	description: 'Open the giveaway list to start, end or reroll giveaways.',
	fullCategory: ['일반']
})
export class GiveawayCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.giveaway })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '나눔 목록을 열어요. 새로 열기, 마감, 다시 뽑기도 여기서 해요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new UserError({
				identifier: 'giveaway_not_in_guild',
				message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
				context: { ephemeral: true }
			});
		}
		assertCanManageGuild(interaction);
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showGiveawayList(interaction);
	}
}
