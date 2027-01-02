import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { type Message, PermissionFlagsBits } from 'discord.js';
import { findFlightMentions } from '@sirubot/utils';
import { getChatToolSettings } from '../../../../services/guildSettings/chatPolicy.ts';
import { isMessageFeatureEnabled } from '../../../../services/guildSettings/modules.ts';
import { resolveChannelToggle } from '../../../../services/guildSettings/types.ts';
import { FLIGHT_EMOJI } from '../views/flightReply.ts';

@ApplyOptions<Listener.Options>({ event: Events.MessageCreate })
export class FlightReactListener extends Listener {
	public override async run(message: Message) {
		if (message.author.bot || !message.inGuild() || message.webhookId) return;
		if (findFlightMentions(message.content).length === 0) return;

		try {
			if (!(await isMessageFeatureEnabled(this.container.guildService, message.guildId, 'flight'))) return;
			const chatTools = await getChatToolSettings(this.container.guildService, message.guildId);
			if (!resolveChannelToggle(chatTools.flight, message.channelId)) return;
			const me = message.guild.members.me;
			if (!me || !message.channel.permissionsFor(me)?.has([PermissionFlagsBits.AddReactions, PermissionFlagsBits.ReadMessageHistory])) return;
			await message.react(FLIGHT_EMOJI);
		} catch (error) {
			this.container.logger.debug(`[flight] react failed (guild ${message.guildId}): ${error}`);
		}
	}
}
