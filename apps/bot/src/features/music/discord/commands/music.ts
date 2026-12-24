import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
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
				.setNameLocalizations({ ko: '음악' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '플레이어를 열어요. 필터, 가사, 시간 이동, 추천도 여기 있어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) return;
		await openPlayer(interaction);
	}
}
