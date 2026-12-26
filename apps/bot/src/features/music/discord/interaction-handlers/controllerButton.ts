import { controllerId } from '../customIds.ts';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { currentThemePreset, emoji } from '@sirubot/utils';
import { AttachmentBuilder, MessageFlags, type ButtonInteraction, type ContainerBuilder } from 'discord.js';
import { panelQueuePages, turnPanelQueue } from '../utils/panelQueue.ts';
import { queueScreen } from '../utils/queueScreen.ts';
import { saveToFavorites } from '../utils/favorites.ts';
import { replyResult, setRepeat, shuffleQueue, toggleAutoplay } from '../utils/playerActions.ts';
import type { RepeatMode, Track } from 'lavalink-client';
import { stop, stopConfirmation, STOP_CONFIRM_MIN_QUEUED } from '../views/stop.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { closeEphemeralMenu, updateControllerOrFail } from '../utils/controllerRefresh.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';
import { chapterSelectRow } from '../views/controller.ts';
import { morePanel, queuePageModal } from '../views/playerMenu.ts';
import { nextRepeatMode } from '../views/repeat.ts';
import { openPlayerScreen } from '../utils/playerScreens.ts';
import { voiceServerView } from '../views/voiceServer.ts';
import { paused, resumed } from '../views/pause.ts';
import { currentChapterIndex } from '../../lavalink/player/chapters.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { notice } from '../../../../lib/notice.ts';
import { formatDayHourMinute } from '../../../../lib/uptime.ts';
import { GUARD_MESSAGES, guardPlayerAccess, replyGuardError } from '../utils/interactionGuards.ts';
import { checkDJOrAlone } from '../utils/permissionCheck.ts';
import { listenerIdsOf, showVoteSkip } from '../managers/voteSkip.ts';
import { actorFromMember } from '../../application/actor.ts';
import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from '@sirubot/utils/playerLimits';

const VOICE_SERVER_IMAGE = 'voice-server.png';

type ControllerButtonId = NonNullable<ReturnType<typeof controllerId.decode>>;
type MoreChoice = Extract<ControllerButtonId, { action: 'morePick' }>['choice'];

export default class ControllerButtonHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.Button
		});
	}

	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = controllerId.decode(interaction.customId);
		return decoded ? this.some(decoded) : this.none();
	}

	private static readonly DJ_COMMANDS = new Set([
		'pause',
		'resume',
		'stop',
		'prev',
		'next',
		'repeat',
		'chapter',
		'volume',
		'shuffle',
		'undoShuffle',
		'autoplay'
	]);
	private static readonly MUSIC_USE_CASE_COMMANDS = new Set([
		'pause',
		'resume',
		'repeat',
		'stop',
		'volume',
		'next',
		'prev',
		'shuffle',
		'undoShuffle',
		'autoplay',
		// 권한은 더 보기에서 고른 화면을 열 때 확인해요.
		'more',
		'morePick',
		'chapterMenu',
		// 상태만 보여줘서 다른 채널에 있어도 볼 수 있어요.
		'voiceServer'
	]);

	public async run(interaction: ButtonInteraction<'cached'>, decoded: ControllerButtonId) {
		const command = decoded.action;
		const existing = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		let player: CustomPlayer;
		if (ControllerButtonHandler.MUSIC_USE_CASE_COMMANDS.has(command)) {
			if (!existing) {
				await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
				return;
			}
			player = existing;
		} else {
			const needsDJ = ControllerButtonHandler.DJ_COMMANDS.has(command);
			const guarded = await guardPlayerAccess(interaction, existing, { dj: needsDJ });
			if (!guarded) return;
			player = guarded;
		}

		switch (command) {
			case 'pause':
				await this.handlePause(interaction, player);
				break;
			case 'resume':
				await this.handleResume(interaction, player);
				break;
			case 'repeat':
				await this.handleRepeat(interaction, player, decoded.mode);
				break;
			case 'stop':
				await this.handleStop(interaction, player);
				break;
			case 'prev':
				await this.handlePrev(interaction);
				break;
			case 'next':
				await this.handleNext(interaction, player);
				break;
			case 'queueView':
				await this.handleQueueView(interaction, player);
				break;
			case 'queuePage':
				await this.handleQueuePage(interaction, player, decoded.page);
				break;
			case 'voiceServer':
				await this.handleVoiceServer(interaction, player);
				break;
			case 'queuePageOpen':
				await interaction.showModal(queuePageModal(panelQueuePages(player)));
				break;
			case 'more':
				await this.handleMore(interaction, player);
				break;
			case 'morePick':
				await this.handleMorePick(interaction, player, decoded.choice);
				break;
			case 'chapterMenu':
				await this.handleChapterMenu(interaction, player);
				break;
			case 'chapter':
				await this.handleChapter(interaction, player, decoded.direction);
				break;
			case 'volume':
				await this.handleVolume(interaction, player, decoded.direction);
				break;
			case 'shuffle':
				await this.handleShuffle(interaction, player);
				break;
			case 'undoShuffle':
				await this.handleUndoShuffle(interaction, player);
				break;
			case 'autoplay':
				await this.handleAutoplay(interaction, player);
				break;
			case 'favorite':
				await this.handleFavorite(interaction, player);
				break;
		}
	}

	/** 껐다 켜는 버튼은 결과를 누른 사람에게만 알리고, 플레이어를 새 상태로 다시 그려요. */
	private async replyToggle(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, toggle: () => Promise<ContainerBuilder>) {
		await replyResult(interaction, toggle, () => updateControllerOrFail(interaction, player));
	}

	private async handlePause(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await this.replyToggle(interaction, player, async () => {
			await this.container.music.pause(actorFromMember(interaction.member));
			return paused();
		});
	}

	private async handleResume(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await this.replyToggle(interaction, player, async () => {
			await this.container.music.resume(actorFromMember(interaction.member));
			return resumed();
		});
	}

	private async handleRepeat(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, mode: RepeatMode) {
		await setRepeat(interaction, mode, () => updateControllerOrFail(interaction, player));
	}

	private async handleChapter(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, direction: 'prev' | 'next') {
		const chapters = player.chapters ?? [];
		const index = currentChapterIndex(player);
		if (chapters.length === 0) {
			await interaction.reply({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [errorView(`${emoji('info')} 이 곡에는 챕터가 없어요.`)]
			});
			return;
		}

		const position = player.position ?? 0;
		let target: number | null = null;
		if (direction === 'prev') {
			if (index !== null && position - chapters[index]!.start > 5_000) {
				target = chapters[index]!.start;
			} else if (index !== null && index > 0) {
				target = chapters[index - 1]!.start;
			} else if (index === null) {
				target = [...chapters].reverse().find((chapter) => chapter.start < position)?.start ?? chapters[0]!.start;
			}
		} else if (direction === 'next') {
			target = chapters.find((chapter) => chapter.start > position)?.start ?? null;
		}

		if (target === null) {
			await interaction.reply({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [errorView(`${emoji('info')} 건너뛸 챕터가 더 없어요.`)]
			});
			return;
		}

		await interaction.deferUpdate();
		await this.container.music.seek(actorFromMember(interaction.member), target);
		await updateControllerOrFail(interaction, player);
	}

	private async handleVolume(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, direction: 'up' | 'down') {
		const VOLUME_STEP = 10;
		const current = player.volume ?? 0;
		const next = Math.max(MUSIC_VOLUME_MIN, Math.min(MUSIC_VOLUME_MAX, current + (direction === 'up' ? VOLUME_STEP : -VOLUME_STEP)));
		if (next === current) {
			await interaction
				.reply({
					flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
					components: [errorView(`${emoji('error')} 볼륨은 **${MUSIC_VOLUME_MIN}**부터 **${MUSIC_VOLUME_MAX}**까지 설정할 수 있어요.`)]
				})
				.catch(() => null);
			return;
		}

		await interaction.deferUpdate();
		await this.container.music.setVolume(actorFromMember(interaction.member), next);
		await updateControllerOrFail(interaction, player);
	}

	private async handleStop(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferUpdate();
		const queued = getUserQueuedTracks(player).length;
		const asked = queued >= STOP_CONFIRM_MIN_QUEUED;
		if (asked) {
			const result = await confirmInFollowUp(interaction, stopConfirmation(queued));
			if (!result.confirmed) return;
			await result.finish(stop());
		}
		const panelChannelId = await guildChannels.getPanelChannel(this.container.guildService, interaction.guildId).catch(() => null);
		await this.container.music.stop(actorFromMember(interaction.member));
		// 고정 패널은 playerNotifier가 쉬는 화면으로 바꿔요.
		if (panelChannelId === interaction.message.channelId) {
			if (!asked) await interaction.followUp({ components: [stop()], flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] });
			return;
		}
		try {
			await interaction.message.edit({
				components: [stop()],
				flags: [MessageFlags.IsComponentsV2]
			});
		} catch {
			await interaction
				.followUp({
					components: [stop()],
					flags: [MessageFlags.IsComponentsV2]
				})
				.catch(() => null);
		}
	}

	private async handlePrev(interaction: ButtonInteraction<'cached'>) {
		await interaction.deferUpdate();
		// trackStart가 새 컨트롤러를 보내므로 edit는 생략한다.
		await this.container.music.previous(actorFromMember(interaction.member));
	}

	private async handleNext(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferUpdate();
		// trackStart 또는 mixer가 컨트롤러를 갱신하므로 edit는 생략한다.
		if (await checkDJOrAlone(interaction.guildId, interaction.member)) {
			await this.container.music.skipNow(actorFromMember(interaction.member));
			return;
		}
		if (!(await guardPlayerAccess(interaction, player))) return;
		await this.startSkipVote(interaction, player);
	}

	private async startSkipVote(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		const currentTrack = player.queue.current;
		if (!currentTrack) return;
		const outcome = await this.container.voteSkip.request({
			requestId: interaction.id,
			actor: actorFromMember(interaction.member),
			listenerIds: listenerIdsOf(interaction.member)
		});
		if (outcome.kind !== 'vote-started') return;
		const { voteId, votes, requiredVotes, djCanForce } = outcome;
		const nextTrack = player.queue.tracks[0] as Track | undefined;
		await showVoteSkip({ interaction, voteId, votes, requiredVotes, djCanForce, currentTrack, nextTrack });
	}

	private async handleQueueView(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.reply({
			components: [queueScreen(player, { ownerId: interaction.user.id })],
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
		});
	}

	private async handleVoiceServer(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const { node } = player;
		const samples = this.container.voiceServerHistory.recent(node);
		// 방금 켜져서 점이 하나뿐이면 그릴 선이 없어요.
		const image =
			samples.length > 1
				? await this.container.dataApi.renderVoiceServerCard({ themePreset: currentThemePreset(), samples }).catch(() => null)
				: null;
		await interaction.editReply({
			components: [
				voiceServerView({
					nodeId: node.id,
					connected: node.connected,
					now: samples.at(-1)!,
					uptime: node.connected && node.stats?.uptime ? formatDayHourMinute(node.stats.uptime / 1000) : null,
					imageName: image && VOICE_SERVER_IMAGE
				})
			],
			files: image ? [new AttachmentBuilder(image, { name: VOICE_SERVER_IMAGE })] : [],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
	}

	private async handleQueuePage(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, page: number) {
		turnPanelQueue(player, page);
		await updateControllerOrFail(interaction, player);
	}

	private async handleMore(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		const { related } = await this.container.guildService.getGuild(interaction.guildId);
		await interaction.reply({
			components: [this.morePanel(player, related)],
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
		});
	}

	private morePanel(player: CustomPlayer, autoplay: boolean): ContainerBuilder {
		return morePanel({
			canShuffle: getUserQueuedTracks(player).length >= 2,
			autoplay,
			repeatMode: player.repeatMode,
			liveLyrics: this.container.playerNotifier.canShowLyrics ? player.cardLyrics : null
		});
	}

	/** 켜고 끄는 버튼은 화면에 상태가 보여서 그 자리에서 바꾸고, 나머지는 새 화면을 연 뒤 이 화면을 닫아요. */
	private async handleMorePick(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, choice: MoreChoice) {
		if (choice === 'repeat' || choice === 'autoplay' || choice === 'liveLyrics') {
			// 가사는 모두가 보는 카드에 나와서, 같은 음성 채널에 있어야 바꿀 수 있어요.
			if (choice === 'liveLyrics' && !(await guardPlayerAccess(interaction, player))) return;
			await interaction.deferUpdate();
			await this.toggleInMorePanel(interaction, player, choice);
			return;
		}
		try {
			if (choice === 'shuffle') await this.handleShuffle(interaction, player);
			else await openPlayerScreen(interaction, choice, player);
		} finally {
			await closeEphemeralMenu(interaction);
		}
	}

	private async toggleInMorePanel(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, choice: 'repeat' | 'autoplay' | 'liveLyrics') {
		const actor = actorFromMember(interaction.member);
		let autoplay: boolean;
		if (choice === 'autoplay') {
			autoplay = (await this.container.music.setAutoplay(actor)).enabled;
		} else {
			if (choice === 'liveLyrics') player.cardLyrics = !player.cardLyrics;
			else await this.container.music.setRepeat(actor, nextRepeatMode(player.repeatMode));
			autoplay = (await this.container.guildService.getGuild(interaction.guildId)).related;
		}
		await interaction.editReply({ components: [this.morePanel(player, autoplay)], flags: [MessageFlags.IsComponentsV2] });
		await updateControllerOrFail(interaction, player);
	}

	private async handleChapterMenu(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.reply({
			components: [chapterSelectRow(player) ?? errorView(`${emoji('info')} 이 곡에는 챕터가 없어요.`)],
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
		});
	}

	private async handleShuffle(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await shuffleQueue(interaction, () => updateControllerOrFail(interaction, player));
	}

	private async handleUndoShuffle(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferUpdate();
		const { count } = await this.container.queueControl.undoShuffle(actorFromMember(interaction.member), { source: 'controller' });
		await interaction.editReply({
			components: [notice(`${emoji('success')} 셔플 전 순서로 **${count}곡**을 되돌렸어요.`)],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
		await updateControllerOrFail(interaction, player);
	}

	private async handleAutoplay(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await toggleAutoplay(interaction, () => updateControllerOrFail(interaction, player));
	}

	private async handleFavorite(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		const current = player.queue.current;
		if (!current || !('encoded' in current)) {
			await interaction.reply({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [errorView(`${emoji('error')} 현재 재생 중인 곡이 없어요.`)]
			});
			return;
		}
		await saveToFavorites(interaction, current);
	}
}
