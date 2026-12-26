import { MessageFlags, type Message } from 'discord.js';
import type { ILogObj, Logger } from 'tslog';
import { ownedGuildChannel } from '../../../../lib/guildChannelChecks.ts';
import { withGuildTheme } from '../../../../lib/guildTheme.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';
import { panelIdleView } from '../../discord/views/panelIdle.ts';
import { lavalinkConfig, type LavalinkDeps } from '../deps.ts';
import type { CustomPlayer } from './customPlayer.ts';

async function fetchRecentTracks(deps: LavalinkDeps, logger: Logger<ILogObj>, guildId: string) {
	try {
		return await deps.trackService.getRecentGuildTracks(guildId, 5);
	} catch (error) {
		logger.warn(`Failed to load recent tracks for guild ${guildId}:`, error);
		return [];
	}
}

export async function buildIdlePanelView(deps: LavalinkDeps, logger: Logger<ILogObj>, guildId: string, { pinned = true }: { pinned?: boolean } = {}) {
	const guild = await deps.guildService.getGuild(guildId);
	const recent = await fetchRecentTracks(deps, logger, guildId);
	return withGuildTheme(
		guildId,
		async () => guild.themePreset,
		() =>
			panelIdleView({
				inputMode: !pinned ? null : guild.panelInputMode === 'select' ? 'select' : 'play',
				recent,
				dashboardUrl: pinned ? lavalinkConfig(deps).dashboardUrl : null,
				guildId
			}),
		{ fresh: true }
	);
}

export async function isPinnedPanelChannel(deps: LavalinkDeps, guildId: string, textChannelId: string): Promise<boolean> {
	try {
		const pinned = await guildChannels.getPanelChannel(deps.guildService, guildId);
		return Boolean(pinned) && pinned === textChannelId;
	} catch {
		return false;
	}
}

export async function fetchPinnedPanelMessage(deps: LavalinkDeps, player: CustomPlayer): Promise<Message | null> {
	try {
		if (!player.textChannelId) return null;
		const [channelId, messageId] = await Promise.all([
			guildChannels.getPanelChannel(deps.guildService, player.guildId),
			guildChannels.getPanelMessage(deps.guildService, player.guildId)
		]);
		if (!channelId || !messageId || channelId !== player.textChannelId) return null;
		const channel = ownedGuildChannel(deps.client, player.guildId, channelId);
		if (!channel?.isTextBased() || !('messages' in channel)) return null;
		const message = await channel.messages.fetch(messageId).catch(() => null);
		return message?.editable ? message : null;
	} catch {
		return null;
	}
}

export async function syncPinnedPanel(
	deps: LavalinkDeps,
	logger: Logger<ILogObj>,
	guildId: string,
	previousChannelId: string | null,
	sendLiveController: (player: CustomPlayer) => Promise<void>
): Promise<void> {
	try {
		const oldMessageId = await guildChannels.getPanelMessage(deps.guildService, guildId);
		const channelId = await guildChannels.getPanelChannel(deps.guildService, guildId);
		const player = deps.audio?.getPlayer?.(guildId);
		const playing = Boolean(player?.queue.current);

		if (channelId && oldMessageId && (previousChannelId === null || previousChannelId === channelId)) {
			if (playing) return;
			const channel = ownedGuildChannel(deps.client, guildId, channelId);
			if (channel?.isTextBased() && 'messages' in channel) {
				const existing = await channel.messages.fetch(oldMessageId).catch(() => null);
				if (existing?.editable) {
					await existing.edit({
						components: [await buildIdlePanelView(deps, logger, guildId)],
						attachments: [],
						files: [],
						flags: [MessageFlags.IsComponentsV2],
						allowedMentions: { roles: [], users: [] }
					});
					return;
				}
			}
		}

		// Clear stored ID before deleting so messageDelete doesn't recreate the panel.
		await guildChannels.setPanelMessage(deps.guildService, guildId, null);
		const oldChannelId = previousChannelId ?? channelId ?? (await guildChannels.getPanelChannel(deps.guildService, guildId));
		if (oldMessageId && oldChannelId) {
			const oldChannel = ownedGuildChannel(deps.client, guildId, oldChannelId);
			if (oldChannel?.isTextBased() && 'messages' in oldChannel) {
				await oldChannel.messages.delete(oldMessageId).catch(() => null);
			}
		}
		if (!channelId) {
			if (player && playing) await sendLiveController(player);
			return;
		}
		const channel = ownedGuildChannel(deps.client, guildId, channelId);
		if (!channel?.isSendable()) return;
		if (player && playing) {
			player.textChannelId = channelId;
			await sendLiveController(player);
			return;
		}
		const message = await channel.send({
			components: [await buildIdlePanelView(deps, logger, guildId)],
			flags: [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications],
			allowedMentions: { roles: [], users: [] }
		});
		await guildChannels.setPanelMessage(deps.guildService, guildId, message.id);
	} catch (error) {
		logger.warn(`Failed to sync panel for guild ${guildId}:`, error);
	}
}
