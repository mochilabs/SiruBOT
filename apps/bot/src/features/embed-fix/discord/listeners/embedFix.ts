import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { type ContainerBuilder, Message, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { MemoryCache, findEmbedFixLinks } from '@sirubot/utils';
import { usageFeatureKey } from '@sirubot/utils/modules';
import { isChannelToggleEnabled } from '../../../../services/guildService.ts';
import * as guildChatPolicy from '../../../../services/guildSettings/chatPolicy.ts';
import { isMessageFeatureEnabled } from '../../../../services/guildSettings/modules.ts';
import type { EmbedFixResolvedItem } from '../../application/embedFixService.ts';
import { embedFixCard } from '../views/embedFix.ts';

const EMBED_FIX_COOLDOWN_MS = 3_000;

interface EmbedFixPayload {
	content?: string;
	components?: ContainerBuilder;
}

function toDiscordPayloads(items: EmbedFixResolvedItem[]): EmbedFixPayload[] {
	const payloads: EmbedFixPayload[] = [];
	for (const item of items) {
		if (item.kind === 'links') {
			payloads.push({ content: item.urls.join('\n') });
			continue;
		}
		const container = embedFixCard(item.result);
		if (container) payloads.push({ components: container });
	}
	return payloads;
}

@ApplyOptions<Listener.Options>({
	event: Events.MessageCreate
})
export class EmbedFixListener extends Listener {
	private readonly cooldowns = new MemoryCache<string, true>({ ttl: EMBED_FIX_COOLDOWN_MS, maxSize: 5_000 });

	public override async run(message: Message) {
		if (message.author.bot || !message.inGuild() || message.webhookId) return;
		if (!message.channel.isSendable()) return;

		try {
			if (!(await isMessageFeatureEnabled(this.container.guildService, message.guildId, 'embed-fix'))) return;
			const settings = await guildChatPolicy.getChatToolSettings(this.container.guildService, message.guildId);
			if (!isChannelToggleEnabled(settings.embedFix, message.channelId)) return;

			const links = findEmbedFixLinks(message.content, settings.embedFixSites);
			if (links.length === 0) return;

			const cooldownKey = `${message.guildId}:${message.author.id}`;
			if (this.cooldowns.has(cooldownKey)) return;
			this.cooldowns.set(cooldownKey, true);

			this.container.usageRecorder?.record(message.guildId, usageFeatureKey('msg', 'embed-fix'));
			const items = await this.container.embedFixService.resolvePayloads(links, settings.embedFixTranslateLang);
			const payloads = toDiscordPayloads(items);
			if (payloads.length > 0) await this.sendPayloads(message, payloads);

			if (settings.embedFixSuppressOriginal) {
				await this.suppressOriginalEmbeds(message);
			}
		} catch (error) {
			this.container.logger.error(`[embedFix] unhandled error (guild ${message.guildId}): ${error}`);
		}
	}

	private async sendPayloads(message: Message<true>, payloads: EmbedFixPayload[]): Promise<void> {
		const username = message.member?.displayName ?? message.author.displayName;
		const avatarURL = message.author.displayAvatarURL({ size: 256, extension: 'png' });

		for (const payload of payloads) {
			const relayOptions = payload.components
				? { username, avatarURL, content: payload.content, components: [payload.components] }
				: { username, avatarURL, content: payload.content ?? '' };
			const relayed = await this.container.webhookRelay.relay(message, relayOptions);
			if (relayed) continue;

			await message
				.reply({
					...(payload.content ? { content: payload.content } : {}),
					...(payload.components ? { components: [payload.components] } : {}),
					flags: payload.components
						? [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications]
						: [MessageFlags.SuppressNotifications],
					allowedMentions: { parse: [] }
				})
				.catch(() => undefined);
		}
	}

	private async suppressOriginalEmbeds(message: Message<true>): Promise<void> {
		const me = message.guild.members.me;
		if (!me) return;
		if (!message.channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageMessages)) return;
		await message.suppressEmbeds(true).catch(() => undefined);
	}
}
