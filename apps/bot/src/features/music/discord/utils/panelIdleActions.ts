import { UserError, container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type RepliableInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { josa } from '../../../../lib/josa.ts';
import { notice } from '../../../../lib/notice.ts';
import { actorFromMember } from '../../application/actor.ts';
import { recentTracksView } from '../views/recentTracks.ts';
import { assertMusicChannel, ensurePlayable } from './playGate.ts';

const RECENT_TRACK_LIMIT = 15;

export async function openRecentTracks(interaction: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const recent = await container.trackService.getRecentGuildTracks(interaction.guildId, RECENT_TRACK_LIMIT);
	await interaction.editReply({
		components: [recent.length > 0 ? recentTracksView(recent) : notice(`${emoji('clock')} 이 서버에서 최근 들은 곡이 없어요.`)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}

export async function playRecent(interaction: RepliableInteraction<'cached'>, trackIds: string[]): Promise<void> {
	await assertMusicChannel(interaction);
	if (!(await ensurePlayable(interaction, (button) => playRecent(button, trackIds)))) return;
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const found = await container.db.track.findMany({ where: { id: { in: trackIds } } });
	const tracks = trackIds.map((id) => found.find((track) => track.id === id)).filter((track) => track !== undefined);
	if (tracks.length === 0) throw new UserError({ identifier: 'track_missing', message: `${emoji('error')} 곡 정보를 찾을 수 없어요.` });

	const titles: string[] = [];
	let startedPlayback = false;
	let firstError: unknown;
	for (const track of tracks) {
		try {
			const result = await container.musicPlay.play(
				actorFromMember(interaction.member),
				{
					query: track.url,
					platform: 'ytsearch',
					requester: { id: interaction.user.id, username: interaction.member.displayName },
					textChannelId: interaction.channelId
				},
				{ kind: 'first' }
			);
			startedPlayback ||= result.wasIdle;
			titles.push((result.queued[0]?.info.title ?? track.title).slice(0, 100));
		} catch (error) {
			firstError ??= error;
		}
	}
	if (titles.length === 0) throw firstError;

	await interaction.editReply({
		components: [notice(`${emoji('success')} ${recentResultText(titles, tracks.length, startedPlayback)}`)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}

function recentResultText(titles: string[], requested: number, startedPlayback: boolean): string {
	const first = titles[0]!;
	if (requested === 1) return `**${first}**${josa(first, '을/를')} ${startedPlayback ? '재생해요' : '대기열에 추가했어요'}.`;
	const failed = requested - titles.length;
	return `**${titles.length}곡**을 대기열에 추가했어요.${failed > 0 ? `\n-# ${failed}곡은 불러오지 못했어요.` : ''}`;
}
