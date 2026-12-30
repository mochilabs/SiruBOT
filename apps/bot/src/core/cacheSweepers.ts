import type { GuildMember, SweeperOptions, User } from 'discord.js';
import { TRAP_SWEEP_MS } from '@sirubot/utils/security';

const HOUR_SECONDS = 60 * 60;
const MESSAGE_SWEEP_SECONDS = 10 * 60;

export interface CacheSweeperDeps {
	/** Music screens read requester names and avatars from the member cache. */
	hasPlayer: (guildId: string) => boolean;
	getCachedMemberIds: () => Iterable<string>;
}

export function createCacheSweepers(deps: CacheSweeperDeps): SweeperOptions {
	return {
		// 보관된 스레드가 가동 시간 내내 채널 캐시에 쌓이지 않도록 한 시간마다 비워요.
		threads: { interval: HOUR_SECONDS, lifetime: HOUR_SECONDS },
		// The honeypot deletes a spammer's last TRAP_SWEEP_MS of messages from this cache, so they must live at least that long.
		messages: { interval: MESSAGE_SWEEP_SECONDS, lifetime: TRAP_SWEEP_MS / 1000 },
		// Voice channel head counts come from cached members, so those in voice always stay.
		guildMembers: {
			interval: HOUR_SECONDS,
			filter: () => (member: GuildMember) =>
				member.id !== member.client.user.id && !member.guild.voiceStates.cache.get(member.id)?.channelId && !deps.hasPlayer(member.guild.id)
		},
		users: {
			interval: HOUR_SECONDS,
			filter: () => {
				const kept = new Set(deps.getCachedMemberIds());
				return (user: User) => user.id !== user.client.user.id && !kept.has(user.id);
			}
		}
	};
}
