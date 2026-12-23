import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'nowplaying',
	description: 'Show the currently playing track.',
	fullCategory: ['음악'],
	preconditions: ['NodeAvailable']
})
export class NowPlayingCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '현재곡' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '현재 재생 중인 곡의 정보를 보여줘요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) return;

		const player = this.container.audio.getPlayer(interaction.guildId);
		const current = player?.queue.current;

		if (!player || !current) {
			await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
			await interaction.editReply({
				components: [await this.container.playerNotifier.idleView(interaction.guildId)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		await interaction.deferReply();
		await this.container.playerNotifier.sendController(player, interaction);
	}
}
