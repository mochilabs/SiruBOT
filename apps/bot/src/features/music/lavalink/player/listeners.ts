import type { Client, VoiceBasedChannel } from 'discord.js';
import type { CustomPlayer } from './customPlayer.ts';

/** 봇이 아니고 소리를 끄지 않은 사람이에요. */
export function listeningMembers(channel: VoiceBasedChannel) {
	return channel.members.filter((member) => !member.user.bot && !member.voice.deaf);
}

/** 채널을 찾지 못하면 듣는 사람이 있다고 봐요. */
export function hasListeners(client: Client, player: CustomPlayer): boolean {
	const channelId = player.voiceChannelId ?? player.options?.voiceChannelId;
	const channel = channelId ? client.channels.cache.get(channelId) : undefined;
	return channel?.isVoiceBased() ? listeningMembers(channel).size > 0 : true;
}
