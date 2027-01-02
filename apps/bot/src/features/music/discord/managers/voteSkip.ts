import { ButtonInteraction, ChatInputCommandInteraction, ComponentType, MessageFlags, type GuildMember, type Message } from 'discord.js';
import { Track } from 'lavalink-client';
import { container } from '@sapphire/framework';
import * as view from '../views/skip.ts';
import { voteSkipId } from '../customIds.ts';
import { actorFromMember } from '../../application/actor.ts';
import { AppError } from '../../../../lib/appError.ts';
import { notice } from '../../../../lib/notice.ts';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';

const VOTE_TIME_MS = 30_000;
const PANEL_VOTE_CLEANUP_MS = 5_000;

export interface ShowVoteSkipOptions {
	/** deferReply를 마친 명령어, 또는 deferUpdate를 마친 버튼이에요. 버튼이면 투표를 새 메시지로 올려요. */
	interaction: ChatInputCommandInteraction<'cached'> | ButtonInteraction<'cached'>;
	voteId: string;
	votes: number;
	requiredVotes: number;
	djCanForce: boolean;
	currentTrack: Track;
	nextTrack?: Track;
}

export function listenerIdsOf(member: GuildMember): Set<string> {
	const members = member.voice.channel?.members.filter(
		(listener) => !listener.user.bot && listener.voice.selfDeaf === false && listener.voice.serverDeaf === false
	);
	return new Set(members?.keys());
}

export async function showVoteSkip(options: ShowVoteSkipOptions): Promise<void> {
	const { interaction, voteId, currentTrack, nextTrack, djCanForce } = options;
	const customId = voteSkipId.encode('vote', { interactionId: voteId });
	const forceCustomId = djCanForce ? voteSkipId.encode('force', { interactionId: voteId }) : undefined;

	const render = (votes: number, requiredVotes: number) =>
		view.voteSkip({ requiredVotes, votes, trackToSkip: currentTrack, nextTrack, customId, forceCustomId });

	let message: Message;
	try {
		const payload = { components: [render(options.votes, options.requiredVotes)], flags: [MessageFlags.IsComponentsV2] as const };
		message = interaction.isButton() ? await interaction.followUp(payload) : await interaction.editReply(payload);
	} catch (error) {
		container.voteSkip.closeVote(voteId);
		throw error;
	}

	const panelChannelId = await guildChannels.getPanelChannel(container.guildService, interaction.guildId).catch(() => null);
	const deleteIfPanelChannel = () => {
		if (!panelChannelId || panelChannelId !== interaction.channelId) return;
		const timer = setTimeout(() => void message.delete().catch(() => null), PANEL_VOTE_CLEANUP_MS);
		timer.unref?.();
	};

	createComponentSession<ButtonInteraction>(message, {
		filter: (i) => i.customId === customId || i.customId === forceCustomId,
		componentType: ComponentType.Button,
		time: VOTE_TIME_MS,
		logger: container.logger,
		onCollect: async (button, session) => {
			if (!button.inCachedGuild()) return;
			const forced = button.customId === forceCustomId;
			const outcome = await (
				forced ? container.voteSkip.forceVote(voteId, actorFromMember(button.member)) : container.voteSkip.castVote(voteId, button.user.id)
			).catch((error: unknown) => {
				if (error instanceof AppError) return { kind: 'rejected' as const, message: error.message };
				throw error;
			});
			switch (outcome.kind) {
				case 'closed':
					// 클릭한 인터랙션을 직접 갱신해야 "상호작용 실패"가 뜨지 않아요.
					await button.update({ components: [view.alreadySkipped()], flags: [MessageFlags.IsComponentsV2] });
					session.settle();
					deleteIfPanelChannel();
					return;
				case 'rejected':
					await button.reply({
						components: [notice(outcome.message)],
						flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
						allowedMentions: { parse: [] }
					});
					return;
				case 'counted':
					await button.update({ components: [render(outcome.votes, outcome.requiredVotes)], flags: [MessageFlags.IsComponentsV2] });
					return;
				case 'passed':
					await button.update({
						components: [
							forced
								? view.trackSkippedByDj({ track: currentTrack })
								: view.trackSkippedByVote({ track: currentTrack, votes: outcome.votes })
						],
						flags: [MessageFlags.IsComponentsV2]
					});
					session.settle();
					deleteIfPanelChannel();
					return;
			}
		},
		onTimeout: async () => {
			const summary = container.voteSkip.closeVote(voteId);
			if (!summary) return;
			await interaction.editReply({
				message: message.id,
				components: [view.voteSkipTimeout({ requiredVotes: summary.requiredVotes, votes: summary.votes })],
				flags: [MessageFlags.IsComponentsV2]
			});
			deleteIfPanelChannel();
		}
	});
}
