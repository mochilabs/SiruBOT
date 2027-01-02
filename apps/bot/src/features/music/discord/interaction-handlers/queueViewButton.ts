import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type MenuActionItemInteraction } from 'discord.js';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import { pageModal } from '../../../../lib/pageJump.ts';
import { actorFromMember } from '../../application/actor.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { requesterIdOf } from '../../lavalink/requester.ts';
import { openRecommendations } from '../managers/recommendSession.ts';
import { GUARD_MESSAGES, guardPlayerAccess, replyGuardError } from '../utils/interactionGuards.ts';
import { redrawQueue, replyNotQueueOwner, type QueuePress } from '../utils/queueActions.ts';
import { queueScreen } from '../utils/queueScreen.ts';
import { resolveQueueTrack } from '../utils/queueSelection.ts';
import { decodeQueueButtonId, queueViewId, type QueueButtonView } from '../utils/queueViewId.ts';
import { queueClearedText, queueOwnRemovedText, queuePages, queueRemovedText, queueShuffledText } from '../views/queue.ts';
import { songSearchModal } from '../views/search.ts';

export default class QueueViewButtonHandler extends InteractionHandler {
	private readonly mutating = new Set<string>();

	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.MessageComponent });
	}

	/** 버튼과 ⋯ 메뉴의 항목을 함께 받아요. */
	public override parse(interaction: ButtonInteraction | MenuActionItemInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const view = decodeQueueButtonId(interaction.customId);
		return view ? this.some(view) : this.none();
	}

	public async run(interaction: QueuePress, view: QueueButtonView) {
		if (view.ownerId !== interaction.user.id) return replyNotQueueOwner(interaction);
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		switch (view.action) {
			case 'page':
				await interaction.update({
					components: [queueScreen(player, { ownerId: view.ownerId, page: view.page })],
					flags: [MessageFlags.IsComponentsV2]
				});
				return;
			case 'pageOpen':
				await interaction.showModal(
					pageModal({
						formId: queueViewId.encode('pageForm', { ownerId: view.ownerId, page: view.page }),
						fieldId: queueViewId.encode('pageNumber'),
						page: view.page,
						pages: queuePages(player)
					})
				);
				return;
			case 'add':
				await interaction.showModal(songSearchModal(queueViewId.encode('addForm', { ownerId: view.ownerId, page: view.page })));
				return;
			case 'recommend':
				if (player?.queue.current) await openRecommendations(interaction, player, player.queue.current);
				else await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
				return;
			default:
				await this.change(interaction, view, player);
		}
	}

	private async change(
		interaction: QueuePress,
		view: Extract<QueueButtonView, { action: 'shuffle' | 'clear' | 'jump' | 'rm' | 'rmUser' | 'mine' }>,
		current: CustomPlayer | undefined
	) {
		const player = await guardPlayerAccess(interaction, current, { dj: view.action === 'jump' ? 'skipping' : view.action !== 'mine' });
		if (!player) return;
		await interaction.deferUpdate();

		// A fast double click would otherwise change the queue twice.
		const key = interaction.message.id;
		if (this.mutating.has(key)) return;
		this.mutating.add(key);
		try {
			await this.applyChange(interaction, view, player);
		} finally {
			this.mutating.delete(key);
		}
	}

	private async applyChange(
		interaction: QueuePress,
		view: Extract<QueueButtonView, { action: 'shuffle' | 'clear' | 'jump' | 'rm' | 'rmUser' | 'mine' }>,
		player: CustomPlayer
	) {
		const actor = actorFromMember(interaction.member);
		switch (view.action) {
			case 'shuffle': {
				const { count } = await this.container.queueControl.shuffle(actor, { source: 'queue-view' });
				await redrawQueue(interaction, player, { feedback: queueShuffledText(count) });
				return;
			}
			case 'rm': {
				const { index, uid } = resolveQueueTrack(player, view.token);
				const { track } = await this.container.queueControl.remove(actor, index, { source: 'queue-view', uid });
				await redrawQueue(interaction, player, { page: view.page, feedback: queueRemovedText(track) });
				return;
			}
			case 'jump': {
				const { index, uid } = resolveQueueTrack(player, view.token);
				await this.container.music.skipNow(actor, { to: index + 1, uid });
				await redrawQueue(interaction, player);
				return;
			}
			case 'clear':
				await this.clear(interaction, player);
				return;
			case 'mine': {
				const { count } = await this.container.queueControl.removeByRequester(actor, actor.userId, { source: 'queue-view' });
				await redrawQueue(interaction, player, { page: view.page, feedback: queueOwnRemovedText(count) });
				return;
			}
			case 'rmUser':
				await this.removeUser(interaction, view, player);
		}
	}

	private async removeUser(interaction: QueuePress, view: { page: number; token: string }, player: CustomPlayer) {
		const { index } = resolveQueueTrack(player, view.token);
		const tracks = getUserQueuedTracks(player);
		const requesterId = requesterIdOf(tracks[index]);
		if (!requesterId) return;
		const count = tracks.filter((track) => requesterIdOf(track) === requesterId).length;
		const result = await confirmInFollowUp(interaction, {
			title: '이 사람 곡을 모두 뺄까요?',
			body: `<@${requesterId}>님이 넣은 ${count}곡이 대기열에서 빠져요. 지금 곡은 계속 나와요.`,
			confirmLabel: '모두 빼기',
			confirmStyle: 'danger'
		});
		if (!result.confirmed) return;
		const removed = await this.container.queueControl.removeByRequester(actorFromMember(interaction.member), requesterId, {
			source: 'queue-view'
		});
		await result.finish(notice(`${emoji('trash')} <@${requesterId}>님의 **${removed.count}곡**을 뺐어요.`));
		await redrawQueue(interaction, player, { page: view.page });
	}

	private async clear(interaction: QueuePress, player: CustomPlayer) {
		const count = getUserQueuedTracks(player).length;
		if (count === 0) {
			await redrawQueue(interaction, player);
			return;
		}
		const result = await confirmInFollowUp(interaction, {
			title: '대기열을 비울까요?',
			body: `담긴 곡 ${count}곡이 모두 사라져요. 지금 곡은 계속 나와요.`,
			confirmLabel: '비우기',
			confirmStyle: 'danger'
		});
		if (!result.confirmed) return;
		const cleared = await this.container.queueControl.clear(actorFromMember(interaction.member), { source: 'queue-view' });
		await result.finish(notice(queueClearedText(cleared.count)));
		await redrawQueue(interaction, player);
	}
}
