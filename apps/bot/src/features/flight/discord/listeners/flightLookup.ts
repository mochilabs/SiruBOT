import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { type Message, MessageFlags, type MessageReaction, type PartialMessageReaction, type PartialUser, type User } from 'discord.js';
import { findFlightMentions, MemoryCache } from '@sirubot/utils';
import { usageFeatureKey } from '@sirubot/utils/modules';
import { dataApiAuthHeaders, gatewayBaseUrl } from '../../../../lib/dataApi.ts';
import { getConfig } from '../../../../lib/config.ts';
import { requestFlightStatus } from '../../../../services/crawlerClient.ts';
import { getChatToolSettings } from '../../../../services/guildSettings/chatPolicy.ts';
import { isMessageFeatureEnabled } from '../../../../services/guildSettings/modules.ts';
import { resolveChannelToggle } from '../../../../services/guildSettings/types.ts';
import { lookupFlight } from '../../application/flightGateway.ts';
import { FLIGHT_EMOJI, flightReplyPayload, type FlightReplyPayload } from '../views/flightReply.ts';
import { createFlightQuota, type FlightQuota } from '../../application/flightQuota.ts';

const REPLY_SEARCH_LIMIT = 50;

@ApplyOptions<Listener.Options>({ event: Events.MessageReactionAdd })
export class FlightLookupListener extends Listener {
	private quota: FlightQuota | null = null;
	// Source message id → the bot's card reply, so toggling the reaction refreshes that reply instead of posting another.
	private readonly replies = new MemoryCache<string, string>({ ttl: 24 * 60 * 60 * 1000, maxSize: 2_000 });

	public override async run(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser) {
		if (user.bot || reaction.emoji.name !== FLIGHT_EMOJI) return;
		try {
			const message: Message = reaction.message.partial ? await reaction.message.fetch() : (reaction.message as Message);
			if (!message.inGuild() || !message.channel.isSendable()) return;
			if (!reaction.users.cache.has(this.container.client.user?.id ?? '') && !(await this.botReacted(reaction))) return;
			if (!(await isMessageFeatureEnabled(this.container.guildService, message.guildId, 'flight'))) return;
			const chatTools = await getChatToolSettings(this.container.guildService, message.guildId);
			if (!resolveChannelToggle(chatTools.flight, message.channelId)) return;

			const mention = findFlightMentions(message.content)[0];
			if (!mention) return;

			this.quota ??= createFlightQuota({ dailyLimit: getConfig().flight.dailyLimit });
			const allowed = this.quota.allow(message.guildId, user.id);
			if (allowed === 'cooldown') return;
			if (allowed === 'daily_limit') {
				await this.reply(
					message,
					flightReplyPayload(
						{ kind: 'unavailable', message: '오늘 항공편 조회 한도를 모두 썼어요. 내일 다시 시도해 주세요.' },
						`${mention.iata}${mention.number}`
					)
				);
				return;
			}

			this.container.usageRecorder?.record(message.guildId, usageFeatureKey('msg', 'flight'));
			const result = await lookupFlight(
				{ logger: this.container.logger, baseUrl: gatewayBaseUrl, authHeaders: dataApiAuthHeaders, requestStatus: requestFlightStatus },
				mention
			);
			const payload = flightReplyPayload(result, `${mention.iata}${mention.number}`);
			const existing = await this.findReply(message);
			if (!existing) {
				const sent = await this.reply(message, payload);
				if (sent) this.replies.set(message.id, sent.id);
				return;
			}
			// A failed refresh keeps the last good card rather than replacing it with an error.
			if (result.kind !== 'ok' && existing.attachments.size > 0) return;
			await existing
				.edit({ ...payload, attachments: [], allowedMentions: { parse: [] } })
				.catch((error) => this.container.logger.debug(`[flight] edit failed: ${error}`));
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

	private async findReply(message: Message<true>): Promise<Message | null> {
		const botId = this.container.client.user?.id;
		if (!botId) return null;
		const cachedId = this.replies.get(message.id);
		if (cachedId) {
			const cached = await message.channel.messages.fetch(cachedId).catch(() => null);
			if (cached) return cached;
			this.replies.delete(message.id);
		}
		const after = await message.channel.messages.fetch({ after: message.id, limit: REPLY_SEARCH_LIMIT }).catch(() => null);
		const found = after?.find((m) => m.author.id === botId && m.reference?.messageId === message.id) ?? null;
		if (found) this.replies.set(message.id, found.id);
		return found;
	}

	private async reply(message: Message<true>, payload: FlightReplyPayload): Promise<Message | null> {
		return message
			.reply({
				components: payload.components,
				files: payload.files,
				allowedMentions: { parse: [], repliedUser: false },
				flags: [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications]
			})
			.catch((error) => {
				this.container.logger.debug(`[flight] reply failed: ${error}`);
				return null;
			});
	}
}
