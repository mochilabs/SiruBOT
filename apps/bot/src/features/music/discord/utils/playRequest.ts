import { container } from '@sapphire/framework';
import { emoji, PLAYER_WEB_CODE_SEARCH_EMPTY } from '@sirubot/utils';
import { MessageFlags, type Message, type RepliableInteraction } from 'discord.js';
import type { Track } from 'lavalink-client';
import { AppError } from '../../../../lib/appError.ts';
import { escapeText } from '../../../../lib/escapeText.ts';
import { notice } from '../../../../lib/notice.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';
import { actorFromMember } from '../../application/actor.ts';
import { assertSafeMusicQuery } from '../../application/queryGuard.ts';
import { showAddedTrack } from '../managers/addedTrackSession.ts';
import type { PlaySearchPlatform } from '../views/play.ts';
import { noSearchResults } from '../views/search.ts';
import { savedPlaylistIdOf } from './autocomplete.ts';
import { assertMusicChannel, ensurePlayable } from './playGate.ts';
import { playlistQueuedCard, promptRemainingPlaylist, type PlayResult } from './playFeedback.ts';

export interface PlayRequest {
	query: string;
	platform?: PlaySearchPlatform;
	placement?: 'next';
}

/** Songs load five at a time, so an imported list of hundreds would stay silent for minutes. */
const MAX_TRACKS_LOADED_BEFORE_REPLY = 100;

const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

/** `/재생`, 노래 찾기 버튼, 메시지 메뉴가 모두 쓰는 곡 추가 흐름이에요. 아직 응답하지 않은 상호작용이어야 해요. */
export async function requestPlay(interaction: RepliableInteraction<'cached'>, request: PlayRequest): Promise<void> {
	const query = request.query.trim();
	const platform = request.platform ?? 'ytsearch';
	assertSafeMusicQuery(query);
	const { placement } = request;
	if (placement && savedPlaylistIdOf(query)) {
		throw new AppError('invalid_input', `${emoji('info')} 저장한 플레이리스트는 바로 다음에 넣을 수 없어요. 위치를 빼고 다시 시도해 주세요.`, {
			ephemeral: true
		});
	}
	if (!interaction.isCommand()) await assertMusicChannel(interaction);
	if (!(await ensurePlayable(interaction, (button) => requestPlay(button, request)))) return;

	await interaction.deferReply({ flags: (await repliesPrivately(interaction)) ? [MessageFlags.Ephemeral] : [] });
	if (await playSavedPlaylist(interaction, query)) return;

	let result: PlayResult;
	try {
		result = await container.musicPlay.play(
			actorFromMember(interaction.member),
			{
				query,
				platform,
				requester: { id: interaction.user.id, username: interaction.user.username },
				textChannelId: interaction.channelId,
				...(placement ? { placement } : {})
			},
			{ kind: 'selected' }
		);
	} catch (error) {
		if (!(error instanceof AppError) || error.code !== PLAYER_WEB_CODE_SEARCH_EMPTY) throw error;
		await interaction.deleteReply().catch(() => null);
		await interaction.followUp({ components: [noSearchResults(query)], flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] });
		return;
	}
	await showResult(interaction, result, /^https?:\/\//i.test(query) ? null : { query, platform }, placement);
}

const URL_IN_TEXT = /https?:\/\/[^\s<>()]+/i;
const MAX_MESSAGE_QUERY_CHARS = 200;

/** 메시지에서 재생할 링크나 곡 제목을 뽑아요. 없으면 null이에요. */
export function extractPlayableQuery(message: Pick<Message, 'content' | 'embeds'>): string | null {
	const content = (message.content ?? '').trim();
	const urlMatch = content.match(URL_IN_TEXT);
	if (urlMatch) return urlMatch[0].replace(/[.,!?;:'"]+$/, '');
	for (const embed of message.embeds ?? []) {
		if (embed.url && /^https?:\/\//i.test(embed.url)) return embed.url;
	}
	const plain = content
		.replace(/<a?:\w+:\d+>/g, '')
		.replace(/<[@#][!&]?\d+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return plain ? plain.slice(0, MAX_MESSAGE_QUERY_CHARS) : null;
}

/** 고정 패널 채널에서는 패널이 마지막 메시지로 남도록 결과를 요청한 사람에게만 보여줘요. */
async function repliesPrivately(interaction: RepliableInteraction<'cached'>): Promise<boolean> {
	return (await guildChannels.getPanelChannel(container.guildService, interaction.guildId)) === interaction.channelId;
}

async function playSavedPlaylist(interaction: RepliableInteraction<'cached'>, query: string): Promise<boolean> {
	const playlistId = savedPlaylistIdOf(query);
	const playlist = playlistId ? await container.playlistService.getPlaylistById(interaction.user.id, playlistId) : null;
	if (!playlist) return false;
	const { tracks } = await container.playlistService.getPlaylistTracks(interaction.user.id, playlist.name);
	const feedback =
		tracks.length > MAX_TRACKS_LOADED_BEFORE_REPLY
			? (await container.playlistPlayback.playSavedTracksProgressive(interaction, tracks)).message
			: await container.playlistPlayback.playSavedTracks(interaction, tracks);
	await interaction.editReply({ components: [notice(`### ${emoji('folder')} ${escapeText(playlist.name)}\n${feedback}`)], ...V2 });
	return true;
}

async function showResult(
	interaction: RepliableInteraction<'cached'>,
	result: PlayResult,
	search: { query: string; platform: PlaySearchPlatform } | null,
	placement?: 'next'
) {
	const { player, playlist, queued, remaining } = result;
	const selectedTrack = playlist?.selectedTrack ?? (playlist && placement ? (queued[0] as Track) : null);
	if (playlist && !selectedTrack) {
		await interaction.editReply({ components: [playlistQueuedCard(playlist, queued)], ...V2 });
		return;
	}
	const showCard = () => showAddedTrack(interaction, { player, track: queued[0]!, search });
	if (playlist && selectedTrack && remaining.length > 0) {
		await promptRemainingPlaylist(interaction, { player, playlist, selectedTrack, remaining }, showCard);
		return;
	}
	await showCard();
}
