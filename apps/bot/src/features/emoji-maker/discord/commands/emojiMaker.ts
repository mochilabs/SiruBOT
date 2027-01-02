import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction } from 'discord.js';
import { openEmojiMaker } from '../emojiMakerForm.ts';

@ApplyOptions<Command.Options>({
	name: 'emojimaker',
	description: 'Draw a pixel-art emoji from a description or an image and add it to the server.',
	fullCategory: ['일반']
})
export class EmojiMakerCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.emojimaker })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '설명이나 그림을 넣는 입력창을 열어 서버 이모지를 만들어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new UserError({
				identifier: 'emojimaker_not_in_guild',
				message: `${emoji('error')} 서버에서만 쓸 수 있어요.`,
				context: { ephemeral: true }
			});
		}
		return openEmojiMaker(interaction);
	}
}
