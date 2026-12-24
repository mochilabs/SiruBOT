import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { openPlaylists } from '../musicScreens.ts';

@ApplyOptions<Command.Options>({ name: 'playlist', description: 'Open your playlists and favorites.', fullCategory: ['음악'] })
export class PlaylistCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.playlist })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '내 플레이리스트와 즐겨찾기를 열어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		}
		await openPlaylists(interaction);
	}
}
