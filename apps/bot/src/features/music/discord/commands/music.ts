import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { openPlayer } from '../musicScreens.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'music',
	description: 'Open the player for filters, lyrics, seek and recommendations.',
	fullCategory: ['음악'],
	preconditions: ['NodeAvailable']
})
export class MusicCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.music })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '플레이어를 열어요. 필터, 가사, 시간 이동, 추천도 여기 있어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		}
		await openPlayer(interaction);
	}
}
