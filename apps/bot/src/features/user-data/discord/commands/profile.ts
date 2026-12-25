import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { showProfileCard } from '../profilePanel.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'profile',
	description: 'View your or another member profile card.',
	fullCategory: ['일반']
})
export class ProfileCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.profile })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '내 카드나 다른 멤버의 카드를 열어요. 생일, 소개, 아바타도 여기서 봐요.' })
				.addUserOption((option) =>
					option
						.setName('user')
						.setNameLocalizations({ ko: '유저' })
						.setDescription('The member to show the profile for.')
						.setDescriptionLocalizations({ ko: '프로필을 볼 멤버예요. 비우면 내 카드를 열어요.' })
						.setRequired(false)
				)
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const target = interaction.options.getUser('user') ?? interaction.user;
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showProfileCard(interaction, target);
	}
}
