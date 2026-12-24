import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { openPlaylistPanel } from '../managers/playlistSession.ts';

@ApplyOptions<Command.Options>({ name: 'playlist', description: 'Open your playlists and favorites.', fullCategory: ['음악'] })
export class PlaylistCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '플레이리스트' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '내 플레이리스트와 즐겨찾기를 열어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) return;
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await openPlaylistPanel(interaction);
	}
}
