import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import type { GuildTextBasedChannel, Message, PartialMessage, ReadonlyCollection, Snowflake } from 'discord.js';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';

@ApplyOptions<Listener.Options>({
	event: Events.MessageBulkDelete
})
export class MessageBulkDeleteListener extends Listener {
	public override async run(messages: ReadonlyCollection<Snowflake, Message | PartialMessage>, channel: GuildTextBasedChannel) {
		if (!this.container.audio) return;
		const guildId = channel.guildId;
		if (!guildId) return;

		const panelMessageId = await guildChannels.getPanelMessage(this.container.guildService, guildId).catch(() => null);
		if (panelMessageId && messages.has(panelMessageId)) {
			await guildChannels.setPanelMessage(this.container.guildService, guildId, null).catch(() => null);
			if (!this.container.audio.getPlayer(guildId)?.queue.current) {
				await this.container.lavalink.playerNotifier.syncPanel(guildId, null);
			}
		}

		const player = this.container.audio.getPlayer(guildId);
		if (player?.messageId && messages.has(player.messageId)) {
			player.messageId = null;
			player.controller = null;
		}
	}
}
