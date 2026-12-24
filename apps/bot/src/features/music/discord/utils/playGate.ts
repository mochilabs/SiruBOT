import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { ButtonInteraction, GuildMember, RepliableInteraction } from 'discord.js';
import { ensureUnblocked, type Blocker } from '../../../../lib/blockedScreen.ts';
import { assertCommandChannel } from '../../../../lib/commandChannelAccess.ts';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import { canAddTracks, MUSIC_ACCESS_MESSAGES } from '../../application/access.ts';
import { actorFromMember } from '../../application/actor.ts';

export async function findPlayBlocker(member: GuildMember): Promise<Blocker | null> {
	const guildId = member.guild.id;
	if (container.audio.nodeManager.nodes.filter((node) => node.connected).size === 0) {
		return {
			message: `${emoji('hourglass')} 지금 음악 서버에 연결할 수 없어요. 잠시 뒤 다시 눌러 주세요.`,
			retryLabel: '다시 해 보기'
		};
	}
	const botVoiceChannelId = member.guild.members.me?.voice.channelId ?? container.audio.getPlayer(guildId)?.voiceChannelId ?? null;
	const djRoleId = await guildPlayback.getDJRole(container.guildService, guildId);
	if (!canAddTracks(actorFromMember(member), botVoiceChannelId, djRoleId)) {
		return {
			message: botVoiceChannelId === null ? MUSIC_ACCESS_MESSAGES.voiceRequired() : MUSIC_ACCESS_MESSAGES.sameVoiceRequired(botVoiceChannelId),
			retryLabel: '들어왔어요, 다시 할게요'
		};
	}
	if (member.voice.channelId && member.voice.deaf) {
		return {
			message: `${emoji('headphone')} 헤드셋 소리가 꺼져 있어요. 소리를 켠 뒤 다시 눌러 주세요.`,
			retryLabel: '켰어요, 다시 할게요'
		};
	}
	return null;
}

export function ensurePlayable(
	interaction: RepliableInteraction<'cached'>,
	retry: (button: ButtonInteraction<'cached'>) => Promise<void>
): Promise<boolean> {
	return ensureUnblocked(interaction, findPlayBlocker, retry);
}

export const assertMusicChannel = (interaction: RepliableInteraction<'cached'>): Promise<void> => assertCommandChannel(interaction, 'musicCommands');
