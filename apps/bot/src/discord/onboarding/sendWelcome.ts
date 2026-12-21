import { container } from '@sapphire/framework';
import { usageFeatureKey } from '@sirubot/utils/modules';
import { ChannelType, MessageFlags, PermissionFlagsBits, type Guild, type GuildBasedChannel, type GuildMember, type TextChannel } from 'discord.js';
import { getConfig } from '../../lib/config.ts';
import type { JoinKind } from '../../services/guildLifecycle.ts';
import { fetchCommandIndex } from '../utils/commandMentions.ts';
import { welcomeView } from '../views/welcome.ts';
import { welcomeGuideView } from '../views/welcomeGuide.ts';
import { pickWelcomeTarget, type WelcomeChannelCandidate } from './welcomeTarget.ts';

function canSend(channel: GuildBasedChannel | null | undefined, me: GuildMember): boolean {
	if (!channel || !channel.isSendable()) return false;
	return channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]) ?? false;
}

function sortedTextChannels(guild: Guild): TextChannel[] {
	return [...guild.channels.cache.values()]
		.filter((c): c is TextChannel => c.type === ChannelType.GuildText)
		.sort((a, b) => (a.parent?.rawPosition ?? -1) - (b.parent?.rawPosition ?? -1) || a.rawPosition - b.rawPosition);
}

function candidates(guild: Guild, me: GuildMember): WelcomeChannelCandidate[] {
	const list: WelcomeChannelCandidate[] = [];
	if (guild.systemChannel) list.push({ id: guild.systemChannel.id, kind: 'system', canSend: canSend(guild.systemChannel, me) });
	if (guild.publicUpdatesChannel) {
		list.push({ id: guild.publicUpdatesChannel.id, kind: 'publicUpdates', canSend: canSend(guild.publicUpdatesChannel, me) });
	}
	for (const channel of sortedTextChannels(guild)) list.push({ id: channel.id, kind: 'text', canSend: canSend(channel, me) });
	return list;
}

export async function sendWelcome(guild: Guild, kind: Exclude<JoinKind, 'skip'>): Promise<boolean> {
	const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
	if (!me) return false;
	const { links } = getConfig();
	const saved = kind === 'first' ? await container.guildLifecycle.getOnboarding(guild.id) : null;
	const view =
		saved && saved.intents.length > 0
			? welcomeGuideView({ guildId: guild.id, intents: saved.intents, index: await fetchCommandIndex(guild.id), showSetupButton: true })
			: welcomeView({ kind, guildId: guild.id, dashboardUrl: links.dashboardUrl, supportServerUrl: links.supportServerUrl });
	const payload = { components: [view], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };

	const target = pickWelcomeTarget(candidates(guild, me));
	try {
		if (target.type === 'channel') {
			const channel = guild.channels.cache.get(target.channelId);
			if (!channel?.isSendable()) return false;
			const sent = await channel.send(payload);
			await container.guildLifecycle.setWelcomeMessage(guild.id, channel.id, sent.id).catch(() => undefined);
		} else {
			const owner = await guild.fetchOwner();
			await owner.send(payload);
			await container.guildLifecycle.setWelcomeMessage(guild.id, null, null).catch(() => undefined);
		}
	} catch (error) {
		container.logger.warn(`[onboarding] 안내를 보내지 못했어요 (guild ${guild.id}, ${target.type}): ${error}`);
		return false;
	}
	container.usageRecorder?.record(guild.id, usageFeatureKey('onboarding', 'sent'));
	return true;
}
