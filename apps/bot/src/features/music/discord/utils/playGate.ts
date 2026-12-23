import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { readChannelToggle } from '@sirubot/utils/guildSettingsContract';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
	type ButtonInteraction,
	type GuildMember,
	type RepliableInteraction
} from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { checkCommandChannel } from '../../../../lib/commandChannelGate.ts';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { notice } from '../../../../lib/notice.ts';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import { canAddTracks, MUSIC_ACCESS_MESSAGES } from '../../application/access.ts';
import { actorFromMember } from '../../application/actor.ts';
import { retryId } from '../customIds.ts';
import { replyComponentError } from './componentErrors.ts';

const RETRY_WINDOW_MS = 5 * 60_000;

export interface PlayBlocker {
	message: string;
	retryLabel: string;
}

export async function findPlayBlocker(member: GuildMember): Promise<PlayBlocker | null> {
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

function blockerView({ message, retryLabel }: PlayBlocker) {
	return notice(message).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(retryId.encode('retry')).setLabel(retryLabel).setEmoji(emoji('repeat')).setStyle(ButtonStyle.Primary)
		)
	);
}

/** 막힌 이유를 고친 뒤 버튼을 누르면 명령을 다시 치지 않아도 `retry`로 이어져요. */
export async function ensurePlayable(
	interaction: RepliableInteraction<'cached'>,
	retry: (button: ButtonInteraction<'cached'>) => Promise<void>
): Promise<boolean> {
	const blocker = await findPlayBlocker(interaction.member);
	if (!blocker) return true;

	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const message = await interaction.editReply({ components: [blockerView(blocker)], flags: [MessageFlags.IsComponentsV2] });
	createComponentSession<ButtonInteraction<'cached'>>(message, {
		owner: { userId: interaction.user.id, accept: (component) => retryId.decode(component.customId) !== null },
		time: RETRY_WINDOW_MS,
		logger: container.logger,
		onCollect: async (button, session) => {
			const stillBlocked = await findPlayBlocker(button.member);
			if (stillBlocked) {
				await button.update({ components: [blockerView(stillBlocked)], flags: [MessageFlags.IsComponentsV2] });
				return;
			}
			if (!session.settle()) return;
			try {
				await retry(button);
			} catch (error) {
				await replyComponentError(button, error);
			}
			await interaction.deleteReply().catch(() => null);
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [notice(blocker.message)], flags: [MessageFlags.IsComponentsV2] }).catch(() => null);
		}
	});
	return false;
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
