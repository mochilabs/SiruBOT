import { container, UserError } from '@sapphire/framework';
import { emoji, resolveYouTubeVideoId } from '@sirubot/utils';
import type { LyricLine } from '@sirubot/utils/lrc';
import {
	MessageFlags,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type MessageComponentInteraction,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { isLyricsNotFound, searchLyrics, searchLyricsForTrack } from '../../../../services/dataApiClient.ts';
import { LYRICS_BUTTON_IDS, liveLyricsView, lyricsView } from '../views/lyrics.ts';
import { lyricsSearchModal } from '../views/playerMenu.ts';
import { changesSpeed } from '../../lavalink/player/panelLyrics.ts';
import { buildLiveLyricsText, liveLinesOf, startLiveLoop } from '../utils/liveLyrics.ts';
import { buildLyricsText, hasTranslation, type LyricsViewMode } from '../utils/lyricsText.ts';
import { commandLabel } from '../../../../lib/commandMention.ts';
import { type ComponentSession, createComponentSession } from '../../../../lib/componentSession.ts';
import { errorView } from '../../../../lib/errorView.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';
import { deletePanelNoticeLater } from '../../lavalink/panelNotice.ts';
import { inFreshGuildTheme } from '../../../../lib/guildThemeScope.ts';

export type LyricsInteraction =
	ChatInputCommandInteraction<'cached'> | ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'> | ModalSubmitInteraction<'cached'>;

/** deferReply를 마친 상호작용의 답장에 가사를 보여줘요. 검색어가 없으면 지금 곡을 찾아요. */
export async function openLyrics(interaction: LyricsInteraction, searchQuery: string | null = null): Promise<void> {
	let query = searchQuery;
	let current: { title: string; artist: string; durationMs: number; sourceName: string | null; videoId: string | null } | null = null;

	if (!query) {
		const player = container.audio.getPlayer(interaction.guildId);
		if (player?.queue.current) {
			const track = player.queue.current;
			query = `${track.info.author} ${track.info.title}`.replace(/\(.*?\)|\[.*?\]/g, '').trim();
			current = {
				title: track.info.title,
				artist: track.info.author,
				durationMs: track.info.duration,
				sourceName: track.info.sourceName ?? null,
				videoId: resolveYouTubeVideoId(track)
			};
		} else {
			throw new UserError({
				identifier: 'lyrics_no_track',
				message: `${emoji('error')} 검색어를 입력하거나 곡을 재생 중이어야 해요.`,
				context: { ephemeral: true }
			});
		}
	}

	const panelChannelId = await guildChannels.getPanelChannel(container.guildService, interaction.guildId).catch(() => null);
	const inPanelChannel = panelChannelId !== null && panelChannelId === interaction.channelId;

	try {
		// 가사 없음은 빈 결과로 바꿔 아래 "찾을 수 없었어요" 분기 하나로 처리해요.
		const results = await (current ? searchLyricsForTrack(current) : searchLyrics(query)).catch((error: unknown) => {
			if (isLyricsNotFound(error)) return [];
			throw error;
		});

		if (!results || results.length === 0 || (!results[0].plainLyrics && !results[0].syncedLyrics)) {
			const reply = await interaction.editReply({
				components: [errorView(`${emoji('error')} **${query}**에 대한 가사를 찾을 수 없었어요.`)],
				flags: [MessageFlags.IsComponentsV2]
			});
			await deletePanelNoticeLater(container.guildService, interaction.guildId, reply, container.guildJobScheduler);
			return;
		}

		let result = results[0];
		let mode: LyricsViewMode = hasTranslation(result) ? 'both' : 'original';
		// 고정 패널이 이미 가사를 보여주는 채널에서는 같은 수정 제한을 나눠 써서 둘 다 느려져요.
		const panelShowsLyrics = current !== null && (await container.playerNotifier.showsLyricsIn(interaction.guildId, interaction.channelId ?? ''));
		const speedChanged = () => {
			const player = container.audio.getPlayer(interaction.guildId);
			return player ? changesSpeed(player) : false;
		};
		const liveLines = () => (current && !panelShowsLyrics && !speedChanged() ? liveLinesOf(result) : null);
		const trackKey = (t: { info: { identifier: string; uri?: string | null } } | null | undefined) =>
			t ? `${t.info.identifier}|${t.info.uri ?? ''}` : null;
		const startKey = trackKey(container.audio.getPlayer(interaction.guildId)?.queue.current);
		const render = (disabled = false) => {
			const translation = hasTranslation(result) ? 'ready' : result.translation?.status === 'pending' ? 'pending' : 'none';
			return {
				components: [
					lyricsView(result.trackName, buildLyricsText(result, mode), {
						translation,
						mode,
						disabled,
						live: liveLines() !== null
					})
				],
				flags: [MessageFlags.IsComponentsV2 as const]
			};
		};

		const message = await interaction.editReply(render());

		const startViewSession = (): void => {
			createComponentSession(message, {
				time: 10 * 60 * 1000,
				owner: { userId: interaction.user.id, command: commandLabel('music') },
				logger: container.logger,
				onCollect: async (button, session) => {
					if (button.customId === LYRICS_BUTTON_IDS.live) {
						const lines = liveLines();
						if (lines) {
							session.settle('live');
							await startLive(button, lines);
							return;
						}
					}
					if (button.customId === LYRICS_BUTTON_IDS.search) {
						await button.showModal(lyricsSearchModal());
						return;
					}
					if (button.customId === LYRICS_BUTTON_IDS.refresh) {
						await button.deferUpdate();
						const refreshed = await (current ? searchLyricsForTrack(current, undefined, { refresh: true }) : searchLyrics(query!)).catch(
							() => null
						);
						if (refreshed?.[0]) result = refreshed[0];
						if (hasTranslation(result)) mode = 'both';
					} else if (button.customId === LYRICS_BUTTON_IDS.mode && button.isStringSelectMenu()) {
						mode = button.values[0] as LyricsViewMode;
					}
					if (button.deferred) await button.editReply(render());
					else await button.update(render());
				},
				onTimeout: async () => {
					// 실시간 가사를 보고 나면 인터랙션이 만료됐을 수 있어 메시지를 직접 지워요.
					if (inPanelChannel) await message.delete().catch(() => null);
					else await interaction.editReply(render(true)).catch(() => null);
				}
			});
		};

		const startLive = async (button: MessageComponentInteraction, lines: LyricLine[]): Promise<void> => {
			const currentTranslation = () => (hasTranslation(result) ? result.translation!.lines! : null);
			const livePayload = (text: string) => ({
				components: [liveLyricsView(result.trackName, text)],
				flags: [MessageFlags.IsComponentsV2 as const]
			});
			await button.update(livePayload(buildLiveLyricsText(lines, -1, currentTranslation())));
			// 번역이 아직 준비 중이면 실시간 동안 10초마다 다시 불러와 줄에 붙여요. 위 update가 실패하면 타이머를 만들지 않아요.
			const refreshTimer = setInterval(() => {
				if (hasTranslation(result) || result.translation?.status !== 'pending' || !current) return;
				void searchLyricsForTrack(current)
					.then((fresh) => void (fresh[0] && (result = fresh[0])))
					.catch(() => null);
			}, 10_000);

			let liveSession: ComponentSession | undefined;
			const stop = startLiveLoop({
				lines,
				getTranslation: currentTranslation,
				getPositionMs: () => container.audio.getPlayer(interaction.guildId)?.position ?? null,
				isSameTrack: () => trackKey(container.audio.getPlayer(interaction.guildId)?.queue.current) === startKey && !speedChanged(),
				// 인터랙션 토큰은 15분 뒤 만료되고 타이머 중 서버 색 변경도 반영하기 위해 메시지를 직접 고쳐요.
				render: (text) => inFreshGuildTheme(interaction.guildId, async () => void (await message.edit(livePayload(text)))),
				onEnd: async () => {
					clearInterval(refreshTimer);
					liveSession?.settle('ended');
					await inFreshGuildTheme(interaction.guildId, () => message.edit(render())).catch(() => null);
					startViewSession();
				}
			});
			liveSession = createComponentSession(message, {
				time: 6 * 60 * 60 * 1000,
				filter: (i) => i.customId === LYRICS_BUTTON_IDS.liveStop,
				logger: container.logger,
				onCollect: async (stopButton) => {
					await stopButton.deferUpdate();
					stop('user');
				},
				onTimeout: () => stop('error')
			});
		};

		startViewSession();
	} catch (error) {
		container.logger.error(`[lyrics] lyrics search failed (guild ${interaction.guildId}): ${error}`);
		throw new UserError({
			identifier: 'lyrics_search_failed',
			message: `${emoji('error')} 가사를 검색하지 못했어요.`,
			context: { ephemeral: true }
		});
	}
}
