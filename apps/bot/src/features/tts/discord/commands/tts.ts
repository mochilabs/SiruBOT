import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { openTtsPanel } from '../ttsPanel.ts';

@ApplyOptions<Command.Options>({ name: 'tts', description: 'Pick the voice that reads your messages.', fullCategory: ['일반'] })
export class TtsCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.tts })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '내 채팅을 읽어 줄 목소리를 골라요. 발음 사전, 서버 읽어주기 설정도 있어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		}
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await openTtsPanel(interaction);
	}
}
