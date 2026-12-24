import { ApplyOptions } from '@sapphire/decorators';
import { Command, RegisterBehavior } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { openAppEmojis, openEmojiReuploadConfirm, uploadEmojis } from '../../developer/developerMenu.ts';
import { getConfig } from '../../../lib/config.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'emojis',
	fullCategory: ['개발'],
	preconditions: ['OwnerOnly']
})
export class EmojisCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand(
			(builder: SlashCommandBuilder) => {
				builder
					.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
					.setName(this.name)
					.setNameLocalizations({ ko: '이모지' })
					.setDescription('Manage app emojis (bot owner only).')
					.setDescriptionLocalizations({ ko: '앱 이모지를 조회, 동기화, 전체 재업로드해요. (봇 소유자 전용)' })
					.addSubcommand((sub) =>
						sub
							.setName('list')
							.setDescription('List registered app emojis.')
							.setDescriptionLocalizations({ ko: '등록된 앱 이모지 목록을 보여요.' })
					)
					.addSubcommand((sub) =>
						sub
							.setName('sync')
							.setDescription('Upload missing PNGs and refresh the cache.')
							.setDescriptionLocalizations({ ko: '미등록 PNG를 업로드하고 캐시를 갱신해요.' })
					)
					.addSubcommand((sub) =>
						sub
							.setName('reupload')
							.setDescription('Delete and re-upload every emoji (new IDs).')
							.setDescriptionLocalizations({ ko: '전체 이모지를 삭제 후 재업로드해요 (ID 갱신).' })
					);
			},
			{ guildIds: [...getConfig().discord.devGuildIds], behaviorWhenNotIdentical: RegisterBehavior.Overwrite }
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		switch (interaction.options.getSubcommand()) {
			case 'list':
				return openAppEmojis(interaction);
			case 'sync':
				return uploadEmojis(interaction, 'sync');
			case 'reupload':
				return openEmojiReuploadConfirm(interaction);
		}
	}
}
