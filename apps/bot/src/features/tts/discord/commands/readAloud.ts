import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { CONTEXT_MENU_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationCommandType, ApplicationIntegrationType, type MessageContextMenuCommandInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { preprocessTtsMessage, TTS_CLIP_MAX_CHARS } from '../../application/chatTts.ts';
import { speak } from '../speak.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'Read Aloud',
	description: 'Read this message aloud in your voice channel.',
	fullCategory: ['일반']
})
export class ReadAloudCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerContextMenuCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName('Read Aloud')
				.setNameLocalizations({ ko: CONTEXT_MENU_NAMES['Read Aloud'] })
				.setType(ApplicationCommandType.Message)
		);
	}

	public override async contextMenuRun(interaction: MessageContextMenuCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		}
		const text = preprocessTtsMessage(interaction.targetMessage).slice(0, TTS_CLIP_MAX_CHARS).trim();
		if (!text) {
			throw new AppError('invalid_input', `${emoji('error')} 이 메시지에는 읽을 글자가 없어요.`, { ephemeral: true });
		}
		await speak(interaction, { text });
	}
}
