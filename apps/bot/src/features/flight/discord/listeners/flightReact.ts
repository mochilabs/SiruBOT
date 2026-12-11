import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { type Message, PermissionFlagsBits } from 'discord.js';
import { findFlightMentions } from '@sirubot/utils';
import { getConfig } from '../../../../lib/config.ts';
import { getChatToolSettings } from '../../../../services/guildSettings/chatPolicy.ts';
import { isMessageFeatureEnabled } from '../../../../services/guildSettings/modules.ts';

export const FLIGHT_EMOJI = '✈️';

export function isFlightGuild(guildId: string): boolean {
	return getConfig().flight.guildIds.includes(guildId);
}

@ApplyOptions<Listener.Options>({ event: Events.MessageCreate })
export class FlightReactListener extends Listener {
	public override async run(message: Message) {
		if (message.author.bot || !message.inGuild() || message.webhookId) return;
		if (!isFlightGuild(message.guildId) || findFlightMentions(message.content).length === 0) return;

		try {
			if (!(await isMessageFeatureEnabled(this.container.guildService, message.guildId, 'flight'))) return;
			const chatTools = await getChatToolSettings(this.container.guildService, message.guildId);
			if (!chatTools.flightEnabled) return;
			const me = message.guild.members.me;
			if (!me || !message.channel.permissionsFor(me)?.has([PermissionFlagsBits.AddReactions, PermissionFlagsBits.ReadMessageHistory])) return;
			await message.react(FLIGHT_EMOJI);
		} catch (error) {
			this.container.logger.debug(`[flight] react failed (guild ${message.guildId}): ${error}`);
		}
	}
}
