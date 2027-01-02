import { GatewayIntentBits, Partials } from 'discord.js';
import { container } from '@sapphire/pieces';
import { BotApplication } from './botApplication.ts';
import { getConfig } from '../lib/config.ts';
import { createCacheSweepers } from './cacheSweepers.ts';
import { SapphireInterfaceLogger } from './logger.ts';
import { VoiceKeepingShardingStrategy } from './voiceKeepingStrategy.ts';

export const createBotClient = (shardIds: number[] | 'auto', shardCount: number) => {
	const config = getConfig();
	return new BotApplication({
		logger: {
			instance: new SapphireInterfaceLogger({
				name: 'SiruBOT',
				minLevel: config.logLevel,
				type: 'pretty',
				hideLogPositionForProduction: config.isProduction
			})
		},
		shards: shardIds,
		shardCount,
		ws: { buildStrategy: (manager) => new VoiceKeepingShardingStrategy(manager) },
		intents: [
			GatewayIntentBits.GuildModeration,
			GatewayIntentBits.GuildMembers,
			GatewayIntentBits.GuildMessageReactions,
			GatewayIntentBits.GuildMessages,
			GatewayIntentBits.Guilds,
			GatewayIntentBits.GuildVoiceStates,
			// Privileged: Discord closes the gateway (4014) unless the portal grants it, so production can turn it off until approved.
			...(config.discord.messageContentIntent ? [GatewayIntentBits.MessageContent] : [])
		],
		// 재시작 전 게시된 역할 패널 반응 이벤트 수신에 partial 필요
		partials: [Partials.Channel, Partials.GuildMember, Partials.Message, Partials.Reaction, Partials.User],
		sweepers: createCacheSweepers({
			hasPlayer: (guildId) => Boolean(container.audio?.getPlayer(guildId)),
			getCachedMemberIds: () => container.client.guilds.cache.values().flatMap((guild) => guild.members.cache.keys())
		})
	});
};
