import { UserError, container } from '@sapphire/framework';
import { createContainer, emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	MessageFlags,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	type ButtonInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { notice } from '../../../../lib/notice.ts';
import { actorFromMember } from '../../application/actor.ts';
import { panelId } from '../customIds.ts';
import { josa } from '../../../../lib/josa.ts';
import { recentTracksView } from '../views/recentTracks.ts';

const RECENT_TRACK_LIMIT = 15;

export async function openPlaylists(interaction: ButtonInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const playlists = (await container.playlistService.getUserPlaylists(interaction.user.id)).filter((playlist) => playlist._count.tracks > 0);
	if (playlists.length === 0) {
		await interaction.editReply({
			components: [errorView(`${emoji('error')} 곡이 담긴 플레이리스트가 없어요. \`/플레이리스트\`로 먼저 만들어 주세요.`)],
			flags: [MessageFlags.IsComponentsV2]
		});
		return;
	}
	const select = new StringSelectMenuBuilder()
		.setCustomId(panelId.encode('playlistPick'))
		.setPlaceholder('재생할 플레이리스트를 고르세요')
		.addOptions(
			playlists.slice(0, 25).map((playlist) => ({
				label: playlist.name.slice(0, 100),
				description: `${playlist._count.tracks}곡`,
				value: playlist.id
			}))
		);
	await interaction.editReply({
		components: [
			createContainer()
				.addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji('scroll')} 대기열에 추가할 플레이리스트를 골라 주세요.`))
				.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select))
		],
		flags: [MessageFlags.IsComponentsV2]
	});
}

export async function playPlaylist(interaction: StringSelectMenuInteraction<'cached'>) {
	await interaction.deferUpdate();
	const playlist = await container.db.playlist.findFirst({ where: { id: interaction.values[0], userId: interaction.user.id } });
	if (!playlist) throw new UserError({ identifier: 'playlist_missing', message: `${emoji('error')} 플레이리스트를 찾을 수 없어요.` });
	const { tracks } = await container.playlistService.getPlaylistTracks(interaction.user.id, playlist.name);
	const feedback = await container.playlistPlayback.playSavedTracks(interaction, tracks);
	await interaction.editReply({ components: [notice(feedback)], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
}

export async function openRecentTracks(interaction: StringSelectMenuInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const recent = await container.trackService.getRecentGuildTracks(interaction.guildId, RECENT_TRACK_LIMIT);
	await interaction.editReply({
		components: [recent.length > 0 ? recentTracksView(recent) : notice(`${emoji('clock')} 이 서버에서 최근 들은 곡이 없어요.`)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}

export async function playRecent(interaction: StringSelectMenuInteraction<'cached'>) {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const found = await container.db.track.findMany({ where: { id: { in: interaction.values } } });
	const tracks = interaction.values.map((id) => found.find((track) => track.id === id)).filter((track) => track !== undefined);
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

export async function replyPanelError(interaction: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>, error: unknown) {
	const known = error instanceof AppError || error instanceof UserError;
	if (!known) container.logger.error(`[panelIdle] ${error}`);
	const message = known ? error.message : `${emoji('error')} 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.`;
	const payload = { flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] as const, components: [errorView(message)] };
	if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => null);
	else await interaction.reply(payload).catch(() => null);
}
