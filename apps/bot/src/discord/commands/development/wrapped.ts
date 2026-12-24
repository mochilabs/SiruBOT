import { ApplyOptions } from '@sapphire/decorators';
import { Command, RegisterBehavior } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import type { WrappedPeriod, WrappedScope } from '../../customIds.ts';
import { openWrappedPicker } from '../../developer/developerMenu.ts';
import { getConfig } from '../../../lib/config.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'wrapped',
	fullCategory: ['개발'],
	preconditions: ['OwnerOnly']
})
export class WrappedCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand(
			(builder) => {
				builder
					.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
					.setName(this.name)
					.setNameLocalizations({ ko: '결산' })
					.setDescription('Render your music Wrapped card (bot owner only).')
					.setDescriptionLocalizations({ ko: '내 음악 결산 카드를 만들어요. (봇 소유자 전용)' })
					.addStringOption((option) =>
						option
							.setName('period')
							.setNameLocalizations({ ko: '기간' })
							.setDescription('Period to summarize (default: last 30 days).')
							.setDescriptionLocalizations({ ko: '요약할 기간이에요. (기본: 최근 30일)' })
							.addChoices(
								{ name: 'Last 30 days', name_localizations: { ko: '최근 30일' }, value: 'month' },
								{ name: 'This year', name_localizations: { ko: '올해' }, value: 'year' },
								{ name: 'All time', name_localizations: { ko: '전체' }, value: 'all' }
							)
					)
					.addStringOption((option) =>
						option
							.setName('scope')
							.setNameLocalizations({ ko: '범위' })
							.setDescription('Which servers to count (default: all servers).')
							.setDescriptionLocalizations({ ko: '집계할 서버 범위예요. (기본: 모든 서버)' })
							.addChoices(
								{ name: 'All servers', name_localizations: { ko: '모든 서버' }, value: 'all' },
								{ name: 'This server', name_localizations: { ko: '이 서버' }, value: 'guild' }
							)
					);
			},
			{ guildIds: [...getConfig().discord.devGuildIds], behaviorWhenNotIdentical: RegisterBehavior.Overwrite }
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const period = (interaction.options.getString('period') ?? 'month') as WrappedPeriod;
		const scope = (interaction.options.getString('scope') ?? 'all') as WrappedScope;
		await openWrappedPicker(interaction, period, scope);
	}
}
