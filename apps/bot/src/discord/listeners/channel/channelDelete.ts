import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { Channel } from 'discord.js';
import type { CustomPlayer } from '../../../features/music/index.ts';
import { inGuildTheme } from '../../../lib/guildThemeScope.ts';
import * as guildChannels from '../../../services/guildSettings/channels.ts';
import * as guildChatPolicy from '../../../services/guildSettings/chatPolicy.ts';

@ApplyOptions<Listener.Options>({
	event: Events.ChannelDelete
})
export class ChannelDeleteListener extends Listener {
	public override async run(channel: Channel): Promise<void> {
		const guildId = 'guild' in channel && channel.guild ? channel.guild.id : null;
		if (!guildId) return;

		this.container.aiChatHistory.dropChannelHistory(channel.id);

		try {
			await guildChatPolicy.removeChannelFromAllFeatures(this.container.guildService, guildId, channel.id);
		} catch (error) {
			this.container.logger.error(`[channelDelete] failed to prune channel values for ${channel.id}:`, error);
		}

		try {
			if ((await guildChannels.getPanelChannel(this.container.guildService, guildId)) === channel.id) {
				await guildChannels.setPanelChannel(this.container.guildService, guildId, null);
				await guildChannels.setPanelMessage(this.container.guildService, guildId, null);
			}
		} catch (error) {
			this.container.logger.error(`[channelDelete] failed to clear the panel channel ${channel.id}:`, error);
		}

		const player = this.container.audio?.getPlayer(guildId) as CustomPlayer | undefined;
		if (!player) return;
		try {
			await inGuildTheme(guildId, () => this.container.playerNotifier.relocate(player, channel.id));
		} catch (error) {
			this.container.logger.error(`[channelDelete] failed to move playback notices from ${channel.id}:`, error);
		}
	}
}
