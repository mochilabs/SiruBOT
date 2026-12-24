import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { readChannelToggle } from '@sirubot/utils/guildSettingsContract';
import type { ButtonInteraction, GuildMember, RepliableInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { ensureUnblocked, type Blocker } from '../../../../lib/blockedScreen.ts';
import { checkCommandChannel } from '../../../../lib/commandChannelGate.ts';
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

/** 버튼과 입력 창은 명령어 채널 제한(CommandChannelAllowed)을 지나지 않아서 여기서 같은 규칙을 확인해요. */
export async function assertMusicChannel(interaction: RepliableInteraction<'cached'>): Promise<void> {
	const { channel, channelId, guildId } = interaction;
	if (!channelId) return;
	const guild = await container.guildService.getGuild(guildId);
	const result = checkCommandChannel({
		scope: 'musicCommands',
		toggle: readChannelToggle(guild, 'musicCommands'),
		channelId: channel?.isThread() ? (channel.parentId ?? channelId) : channelId,
		panelChannelId: guild.panelChannelId
	});
	if (!result.allowed) throw new AppError('forbidden', `${emoji('info')} ${result.message}`, { ephemeral: true });
}
