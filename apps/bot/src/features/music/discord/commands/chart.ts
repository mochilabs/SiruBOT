import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { chartView } from '../views/chart.ts';

@ApplyOptions<Command.Options>({ name: 'chart', description: 'Play the Melon, Genie or Apple Music chart.', fullCategory: ['음악'] })
export class ChartCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.chart })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '멜론, 지니, Apple Music 인기곡을 골라서 재생해요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		}
		await interaction.deferReply();
		const chart = await this.container.crawler.fetchChart('melon');
		await interaction.editReply({ components: [chartView(chart)], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	}
}
