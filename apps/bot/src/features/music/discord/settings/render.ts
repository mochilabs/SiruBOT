import { container } from '@sapphire/framework';
import { WARN_COLOR } from '@sirubot/utils';
import { MessageFlags, type RepliableInteraction } from 'discord.js';
import { getConfig } from '../../../../lib/config.ts';
import { notice } from '../../../../lib/notice.ts';
import { settingsView } from '../views/settings.ts';
import type { SettingsApplyResult, SettingsScreen, SettingsViewContext } from './types.ts';

async function mainContext(guildId: string): Promise<SettingsViewContext> {
	const [rolePanels, ticket] = await Promise.all([container.rolePanelService.getPanels(guildId), container.ticketService.getConfig(guildId)]);
	return { rolePanelCount: rolePanels.length, ticketPanelChannelId: ticket?.enabled && ticket.panelMessageId ? ticket.panelChannelId : null };
}

async function screenContext(guildId: string, screen: SettingsScreen): Promise<SettingsViewContext> {
	if (screen === 'main') return mainContext(guildId);
	if (screen === 'chatTools') return { countingCurrent: (await container.countingState.load(guildId))?.current };
	return {};
}

/** `deferReply`나 `deferUpdate`를 마친 상호작용의 메시지에 설정 화면을 그려요. */
export async function renderSettings(
	interaction: RepliableInteraction<'cached'>,
	screen: SettingsScreen,
	result?: SettingsApplyResult
): Promise<void> {
	const { guildId } = interaction;
	const [guild, extra] = await Promise.all([container.guildService.getGuild(guildId), screenContext(guildId, screen)]);
	const context = { channelId: interaction.channelId ?? undefined, emptyGraceMs: getConfig().tempVoice.emptyGraceMs, ...extra };
	await interaction.editReply({
		components: [settingsView(guild, screen, context)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
	if (!result) return;
	await interaction.followUp({
		flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
		components: [notice(result.notice, result.warn ? WARN_COLOR : undefined)],
		allowedMentions: { parse: [] }
	});
}
