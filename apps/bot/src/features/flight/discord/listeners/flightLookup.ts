import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { type Message, MessageFlags, type MessageReaction, type PartialMessageReaction, type PartialUser, type User } from 'discord.js';
import { findFlightMentions } from '@sirubot/utils';
import { usageFeatureKey } from '@sirubot/utils/modules';
import { dataApiAuthHeaders, gatewayBaseUrl } from '../../../../lib/dataApi.ts';
import { getConfig } from '../../../../lib/config.ts';
import { getChatToolSettings } from '../../../../services/guildSettings/chatPolicy.ts';
import { isMessageFeatureEnabled } from '../../../../services/guildSettings/modules.ts';
import { lookupFlight } from '../../application/flightGateway.ts';
import { createFlightQuota, type FlightQuota } from '../../application/flightQuota.ts';
import { FLIGHT_EMOJI, isFlightGuild } from './flightReact.ts';

@ApplyOptions<Listener.Options>({ event: Events.MessageReactionAdd })
export class FlightLookupListener extends Listener {
	private quota: FlightQuota | null = null;

	public override async run(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) {
		if (user.bot || reaction.emoji.name !== FLIGHT_EMOJI) return;
		try {
			const message: Message = reaction.message.partial ? await reaction.message.fetch() : (reaction.message as Message);
			if (!message.inGuild() || !isFlightGuild(message.guildId) || !message.channel.isSendable()) return;
			if (!reaction.users.cache.has(this.container.client.user?.id ?? '') && !(await this.botReacted(reaction))) return;
			if (!(await isMessageFeatureEnabled(this.container.guildService, message.guildId, 'flight'))) return;
			const chatTools = await getChatToolSettings(this.container.guildService, message.guildId);
			if (!chatTools.flightEnabled) return;

			const mention = findFlightMentions(message.content)[0];
			if (!mention) return;

			this.quota ??= createFlightQuota({ dailyLimit: getConfig().flight.dailyLimit });
			const allowed = this.quota.allow(message.guildId, user.id);
			if (allowed === 'cooldown') return;
			if (allowed === 'daily_limit') {
				await this.reply(message, { content: '오늘 항공편 조회 한도를 모두 썼어요. 내일 다시 시도해 주세요.' });
				return;
			}

			this.container.usageRecorder?.record(message.guildId, usageFeatureKey('msg', 'flight'), user.id);
			const result = await lookupFlight({ logger: this.container.logger, baseUrl: gatewayBaseUrl, authHeaders: dataApiAuthHeaders }, mention);
			if (result.kind === 'not_found') {
				await this.reply(message, { content: `${mention.iata}${mention.number} 편 정보를 찾지 못했어요.` });
			} else if (result.kind === 'unavailable') {
				await this.reply(message, { content: result.message });
			} else if (result.card) {
				await this.reply(message, { files: [{ attachment: result.card, name: `${mention.iata}${mention.number}.png` }] });
			} else {
				await this.reply(message, { content: `${result.flight.ident} 카드를 그리지 못했어요.` });
			}
		} catch (error) {
			this.container.logger.error(`[flight] lookup failed: ${error}`);
		}
	}

	private async botReacted(reaction: MessageReaction | PartialMessageReaction): Promise<boolean> {
		const botId = this.container.client.user?.id;
		if (!botId) return false;
		const users = await reaction.users.fetch({ limit: 100 }).catch(() => null);
		return users?.has(botId) ?? false;
	}

	private async reply(message: Message<true>, payload: { content?: string; files?: { attachment: Buffer; name: string }[] }): Promise<void> {
		await message
			.reply({ ...payload, allowedMentions: { repliedUser: false }, flags: [MessageFlags.SuppressNotifications] })
			.catch((error) => this.container.logger.debug(`[flight] reply failed: ${error}`));
	}
}
