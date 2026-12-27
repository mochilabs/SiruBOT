import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { PermissionFlagsBits, type Message } from 'discord.js';
import { inGuildTheme } from '../../../../lib/guildThemeScope.ts';
import { isMessageFeatureEnabled } from '../../../../services/guildSettings/modules.ts';

@ApplyOptions<Listener.Options>({ event: Events.MessageCreate })
export class SecurityGuardListener extends Listener {
	public override async run(message: Message) {
		if (message.author.bot || message.webhookId || message.system || !message.inGuild()) return;
		if (!(await isMessageFeatureEnabled(this.container.guildService, message.guildId, 'security'))) return;
		const { guild, author } = message;
		await inGuildTheme(message.guildId, () =>
			this.container.securityService.handleMessage({
				guildId: message.guildId,
				channelId: message.channelId,
				parentChannelId: message.channel.isThread() ? message.channel.parentId : null,
				messageId: message.id,
				userId: author.id,
				userName: message.member?.displayName ?? author.displayName,
				content: message.content,
				sentAt: message.createdTimestamp,
				isTrusted: async () => {
					if (author.id === guild.ownerId) return true;
					const member = message.member ?? (await guild.members.fetch(author.id).catch(() => null));
					return member?.permissions.has(PermissionFlagsBits.ManageGuild) ?? false;
				}
			})
		);
	}
}
