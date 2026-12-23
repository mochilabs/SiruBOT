import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { openTtsPanel } from '../ttsPanel.ts';

@ApplyOptions<Command.Options>({ name: 'tts', description: 'Pick the voice that reads your messages.', fullCategory: ['일반'] })
export class TtsCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: 'tts' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '내 낭독 목소리를 골라요. 복제 음성, 발음 사전, 서버 낭독 설정도 있어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) return;
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await openTtsPanel(interaction);
	}
}
