import { controllerId } from '../customIds.ts';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ButtonInteraction } from 'discord.js';
import { queueEmpty, queueList, QUEUE_PAGE_SIZE } from '../views/queue.ts';
import type { RepeatMode, Track } from 'lavalink-client';
import { stop } from '../views/stop.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { updateControllerOrFail } from '../utils/controllerRefresh.ts';
import { currentChapterIndex } from '../../lavalink/player/chapters.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { notice } from '../../../../lib/notice.ts';
import { GUARD_MESSAGES, guardPlayerAccess, replyGuardError } from '../utils/interactionGuards.ts';
import { checkDJOrAlone } from '../utils/permissionCheck.ts';
import { listenerIdsOf, showVoteSkip } from '../managers/voteSkip.ts';
import { actorFromMember } from '../../application/actor.ts';
import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from '@sirubot/utils/playerLimits';
import { josa } from '../../../../lib/josa.ts';

const STOP_CONFIRM_MIN_QUEUED = 5;

type ControllerButtonId = NonNullable<ReturnType<typeof controllerId.decode>>;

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
		'autoplay'
	]);

	public async run(interaction: ButtonInteraction<'cached'>, decoded: ControllerButtonId) {
		const command = decoded.action;
		const existing = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		let player: CustomPlayer;
		if (ControllerButtonHandler.MUSIC_USE_CASE_COMMANDS.has(command)) {
			if (!existing) {
				await replyGuardError(interaction, GUARD_MESSAGES.noPlayer);
				return;
			}
			player = existing;
		} else {
			const needsDJ = ControllerButtonHandler.DJ_COMMANDS.has(command);
			const guarded = await guardPlayerAccess(interaction, existing, needsDJ ? GUARD_MESSAGES.djOnlyControl : undefined);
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

	private async handlePause(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferUpdate();
		await this.container.music.pause(actorFromMember(interaction.member));
		await updateControllerOrFail(interaction, player);
	}

	private async handleResume(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferUpdate();
		await this.container.music.resume(actorFromMember(interaction.member));
		await updateControllerOrFail(interaction, player);
	}

	private async handleRepeat(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, mode: RepeatMode) {
		await interaction.deferUpdate();
		await this.container.music.setRepeat(actorFromMember(interaction.member), mode);
		await updateControllerOrFail(interaction, player);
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
		if (queued >= STOP_CONFIRM_MIN_QUEUED) {
			const result = await confirmInFollowUp(interaction, {
				title: '재생을 멈추고 대기열을 비울까요?',
				body: `대기열에 담긴 곡 ${queued}곡이 모두 사라지고 되돌릴 수 없어요.`,
				confirmLabel: '멈추고 비우기',
				cancelLabel: '계속 들을래요'
			});
			if (!result.confirmed) return;
			await result.finish(notice(`${emoji('stop')} 재생을 멈췄어요.`));
		}
		await this.container.music.stop(actorFromMember(interaction.member));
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
			listenerIds: listenerIdsOf(interaction.member),
			force: false,
			to: null
		});
		if (outcome.kind !== 'vote-started') return;
		const { voteId, votes, requiredVotes, djCanForce } = outcome;
		const nextTrack = player.queue.tracks[0] as Track | undefined;
		await showVoteSkip({ interaction, voteId, votes, requiredVotes, djCanForce, currentTrack, nextTrack });
	}

	private async handleQueueView(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		const tracks = getUserQueuedTracks(player);
		if (tracks.length === 0) {
			await interaction.reply({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [queueEmpty()]
			});
			return;
		}

		const totalPages = Math.ceil(tracks.length / QUEUE_PAGE_SIZE);
		await interaction.reply({
			components: [queueList({ player, page: 1, totalPages, authorId: interaction.user.id })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}

	private async handleShuffle(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const { count } = await this.container.queueControl.shuffle(actorFromMember(interaction.member), { source: 'controller' });
		const view = notice(`${emoji('shuffle')} 대기열의 **${count}곡**을 셔플했어요.`);
		view.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder().setCustomId(controllerId.encode('undoShuffle')).setLabel('셔플 되돌리기').setStyle(ButtonStyle.Secondary)
			)
		);
		await interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
		await updateControllerOrFail(interaction, player);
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
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const { enabled } = await this.container.music.setAutoplay(actorFromMember(interaction.member));
		await interaction.editReply({
			components: [notice(`${emoji('sparkle')} 추천 곡 자동재생을 **${enabled ? '켰어요' : '껐어요'}**.`)],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
		await updateControllerOrFail(interaction, player);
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
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await this.container.playlistService.getOrCreateFavoritesPlaylist(interaction.user.id);
		await this.container.playlistService.addTrack(interaction.user.id, '즐겨찾기', current);
		await interaction.editReply({
			components: [notice(`${emoji('heart')} **${current.info.title}**${josa(current.info.title, '을/를')} 즐겨찾기에 추가했어요.`)],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
	}
}
