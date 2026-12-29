import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { getConfig } from '../../../../lib/config.ts';
import { collectDebugReport } from '../collectDebugReport.ts';
import { debugIssueView } from '../views/debugReport.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'debug',
	description: 'Make a code that helps the bot developer look into a bug.',
	fullCategory: ['일반']
})
export class DebugCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.debug })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '버그를 알려 줄 때 함께 보낼 코드를 만들어요.' })
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const from = { userId: interaction.user.id, guildId: interaction.guildId };
		const issue = await this.container.debugReports.issue(from, () => collectDebugReport(interaction));
		if (issue.kind === 'unavailable') throw new AppError('unavailable', '지금은 디버그 코드를 저장할 수 없어요. 잠시 뒤 다시 해 주세요.');
		await interaction.editReply({
			components: [debugIssueView(issue, getConfig().links.supportServerUrl)],
			flags: [MessageFlags.IsComponentsV2]
		});
	}
}
