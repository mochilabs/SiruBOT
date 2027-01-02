import { container } from '@sapphire/framework';
import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { getConfig } from '../../../lib/config.ts';
import { collectDebugReport } from './collectDebugReport.ts';
import { debugIssueView } from './views/debugReport.ts';

export async function openDebugCode(interaction: ChatInputCommandInteraction): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const from = { userId: interaction.user.id, guildId: interaction.guildId };
	const issue = await container.debugReports.issue(from, () => collectDebugReport(interaction));
	if (issue.kind === 'unavailable') throw new AppError('unavailable', '지금은 디버그 코드를 저장할 수 없어요. 잠시 후 다시 시도해 주세요.');
	await interaction.editReply({
		components: [debugIssueView(issue, getConfig().links.supportServerUrl)],
		flags: [MessageFlags.IsComponentsV2]
	});
}
