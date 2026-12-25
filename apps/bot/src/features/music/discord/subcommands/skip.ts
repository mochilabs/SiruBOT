import { container, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ChatInputCommandInteraction, MessageFlags, SlashCommandSubcommandBuilder } from 'discord.js';
import type { Track } from 'lavalink-client';
import { actorFromMember } from '../../application/actor.ts';
import * as skipView from '../views/skip.ts';
import { listenerIdsOf, showVoteSkip } from '../managers/voteSkip.ts';

export const name = 'skip';
export const ko = COMMAND_NAMES.skip;
export const description = '현재 재생 중인 곡을 건너뛰어요.';
export const descriptionEn = 'Skip the current track.';
export const preconditions = ['NodeAvailable', 'VoiceConnected', 'SameVoiceChannel', 'MemberListenable', 'SongPlaying'];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	return sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const player = container.audio.getPlayer(interaction.guildId);
	const currentTrack = player?.queue.current as Track | undefined;
	const voiceChannel = interaction.member?.voice.channel;
	if (!player || !currentTrack || !voiceChannel) {
		throw new UserError({
			identifier: 'skip_no_player',
			message: `${emoji('error')} 재생 중인 곡이 없어요.`,
			context: { ephemeral: true }
		});
	}

	await interaction.deferReply();

	const outcome = await container.voteSkip.request({
		requestId: interaction.id,
		actor: actorFromMember(interaction.member),
		listenerIds: listenerIdsOf(interaction.member)
	});

	if (outcome.kind === 'vote-started') {
		await showVoteSkip({
			interaction,
			voteId: outcome.voteId,
			votes: outcome.votes,
			requiredVotes: outcome.requiredVotes,
			djCanForce: outcome.djCanForce,
			currentTrack,
			nextTrack: player.queue.tracks[0] as Track | undefined
		});
		return;
	}
	const skippedRelated = outcome.kind === 'skipped' && outcome.by === 'related';
	await interaction.editReply({
		components: [skippedRelated ? skipView.trackRelatedSkipped({ track: currentTrack }) : skipView.trackSkipped({ track: currentTrack })],
		flags: [MessageFlags.IsComponentsV2]
	});
}
