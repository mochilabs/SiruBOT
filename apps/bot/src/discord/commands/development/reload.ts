import { ApplyOptions } from '@sapphire/decorators';
import { Command, RegisterBehavior, UserError } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { notice } from '../../../lib/notice.ts';
import { getConfig } from '../../../lib/config.ts';
import { truncateText } from '../../../lib/text.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'reload',
	fullCategory: ['개발'],
	preconditions: ['OwnerOnly']
})
export class ReloadCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand(
			(builder) => {
				builder
					.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
					.setName(this.name)
					.setNameLocalizations({ ko: '리로드' })
					.setDescription('Reload commands.')
					.setDescriptionLocalizations({ ko: '명령어를 리로드해요.' });
			},
			{ guildIds: [...getConfig().discord.devGuildIds], behaviorWhenNotIdentical: RegisterBehavior.Overwrite }
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new UserError({
				identifier: 'reload_not_in_guild',
				message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
				context: { ephemeral: true }
			});
		}

		await interaction.deferReply();

		const res = await Promise.all(
			this.container.stores.map(async (store) => {
				const paths = [];
				for (const piece of store.values()) {
					if (piece.location.virtual) continue;
					try {
						await piece.reload();
						paths.push({
							name: piece.location.name,
							success: true
						});
					} catch (error) {
						this.container.logger.error(error);
						paths.push({
							name: piece.location.name,
							success: false
						});
					}
				}

				return {
					storeName: store.name,
					pieceNames: paths
				};
			})
		);

		const storesRes = res.map((store) => {
			return `:white_check_mark: \`\`${store.storeName}\`\`\n${store.pieceNames.map((name) => `- \`\`${name.name}\`\` ${name.success ? ':white_check_mark:' : ':x:'}`).join('\n')}`;
		});

		await interaction.editReply({
			components: [notice(truncateText(storesRes.join('\n'), 4000))],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { users: [interaction.user.id], roles: [] }
		});
	}
}
