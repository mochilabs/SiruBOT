import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { CONTEXT_MENU_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationCommandType, ApplicationIntegrationType, type MessageContextMenuCommandInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { extractPlayableQuery, requestPlay } from '../utils/playRequest.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'Play This',
	description: 'Play a link or song title from this message.',
	fullCategory: ['음악']
})
export class PlayThisCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerContextMenuCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName('Play This')
				.setNameLocalizations({ ko: CONTEXT_MENU_NAMES['Play This'] })
				.setType(ApplicationCommandType.Message)
		);
	}

	public override async contextMenuRun(interaction: MessageContextMenuCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		}
		const query = extractPlayableQuery(interaction.targetMessage);
		if (!query) {
			throw new AppError('invalid_input', `${emoji('error')} 이 메시지에는 재생할 링크나 곡 제목이 없어요.`, { ephemeral: true });
		}
		await requestPlay(interaction, { query });
	}
}
