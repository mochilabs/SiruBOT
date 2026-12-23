import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { queueScreen } from '../utils/queueScreen.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'queue',
	description: 'View and manage the music queue.',
	fullCategory: ['음악']
})
export class QueueCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '대기열' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '다음에 나올 곡을 보고 바꿔요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) return;
		await interaction.reply({
			components: [queueScreen(this.container.audio.getPlayer(interaction.guildId), { ownerId: interaction.user.id })],
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
	}
}
