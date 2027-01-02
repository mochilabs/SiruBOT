import { emoji } from '@sirubot/utils';
import {
	MessageFlags,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { errorView } from '../../../../lib/errorView.ts';
import { MUSIC_ACCESS_MESSAGES } from '../../application/access.ts';
import { checkInBotVoice, djOnlyProblem } from './permissionCheck.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';

type ControllerInteraction =
	ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'> | StringSelectMenuInteraction<'cached'> | ModalSubmitInteraction<'cached'>;

export const GUARD_MESSAGES = {
	presetOwnerOnly: () => `${emoji('error')} 내 EQ 프리셋은 이 필터 창을 연 사람만 쓸 수 있어요.`,
	noPlayer: () => `${emoji('error')} 재생 중인 곡이 없어요.`
} as const;

export async function replyGuardError(interaction: ControllerInteraction, message: string): Promise<void> {
	const payload = {
		flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] as const,
		components: [errorView(message)],
		allowedMentions: { parse: [] }
	};
	if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
	else await interaction.reply(payload);
}

export interface PlayerAccessOptions {
	/** DJ 역할이 있거나 혼자 있어야 해요. `skipping`은 곡을 넘기는 일이라 투표도 함께 안내해요. */
	dj?: boolean | 'skipping';
}

export async function guardPlayerAccess(
	interaction: ControllerInteraction,
	player: CustomPlayer | undefined,
	{ dj = false }: PlayerAccessOptions = {}
): Promise<CustomPlayer | null> {
	const { guildId, member } = interaction;
	const botVoiceChannelId = interaction.guild.members.me?.voice.channelId ?? player?.voiceChannelId ?? null;
	if (!(await checkInBotVoice(guildId, member, botVoiceChannelId))) {
		const inVoice = Boolean(member.voice.channelId);
		await replyGuardError(
			interaction,
			inVoice ? MUSIC_ACCESS_MESSAGES.sameVoiceRequired(botVoiceChannelId) : MUSIC_ACCESS_MESSAGES.voiceRequired()
		);
		return null;
	}
	const djProblem = dj ? await djOnlyProblem(guildId, member, { skipping: dj === 'skipping' }) : null;
	if (djProblem) {
		await replyGuardError(interaction, djProblem);
		return null;
	}
	if (!player) {
		await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
		return null;
	}
	return player;
}
