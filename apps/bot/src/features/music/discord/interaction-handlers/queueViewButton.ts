import { InteractionHandler, InteractionHandlerTypes, UserError } from '@sapphire/framework';
import { type ButtonInteraction, MessageFlags } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { AppError } from '../../../../lib/appError.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { notice } from '../../../../lib/notice.ts';
import { actorFromMember } from '../../application/actor.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import { queueList, queueEmpty, QUEUE_PAGE_SIZE } from '../views/queue.ts';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { GUARD_MESSAGES, guardPlayerAccess } from '../utils/interactionGuards.ts';
import { resolveQueueSelection } from '../utils/queueSelection.ts';
import { clampQueuePage, decodeQueueButtonId, QUEUE_VIEW_MESSAGES, type QueueButtonView } from '../utils/queueViewId.ts';

type ParsedQueueButton = { view: QueueButtonView };

export default class QueueViewButtonHandler extends InteractionHandler {
	private readonly mutating = new Set<string>();

	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, {
			...options,
			interactionHandlerType: InteractionHandlerTypes.Button
		});
	}

	public override parse(interaction: ButtonInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const view = decodeQueueButtonId(interaction.customId);
		if (!view) return this.none();
		return this.some<ParsedQueueButton>({ view });
	}

	private async replyEphemeral(interaction: ButtonInteraction<'cached'>, message: string) {
		await interaction.reply({
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
			components: [errorView(message)]
		});
	}

	public async run(interaction: ButtonInteraction<'cached'>, { view }: ParsedQueueButton) {
		if (view.ownerId !== interaction.user.id) {
			await this.replyEphemeral(interaction, QUEUE_VIEW_MESSAGES.notOwner);
			return;
		}

		if (view.action === 'page') {
			await this.handlePage(interaction, view);
			return;
		}

		const player = await guardPlayerAccess(
			interaction,
			this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined,
			GUARD_MESSAGES.djOnlyControl
		);
		if (!player) return;

		if (view.action === 'shuffle') {
			await this.handleShuffle(interaction, player, view);
			return;
		}
		if (view.action === 'clear') {
			await this.handleClear(interaction, player);
			return;
		}

		if (view.token === null) {
			await this.replyEphemeral(interaction, QUEUE_VIEW_MESSAGES.noSelection);
			return;
		}
		let trackIndex: number;
		try {
			trackIndex = resolveQueueSelection(player, view.token);
		} catch (error) {
			if (!(error instanceof UserError)) throw error;
			await this.replyEphemeral(interaction, error.message);
			return;
		}

		if (view.action === 'rm') await this.handleRemove(interaction, player, view);
		else await this.handleJumpTo(interaction, player, trackIndex);
	}

	private async handlePage(interaction: ButtonInteraction<'cached'>, view: QueueButtonView) {
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		const tracks = player ? getUserQueuedTracks(player) : [];
		if (!player || tracks.length === 0) {
			await interaction.update({
				components: [queueEmpty()],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		const totalPages = Math.ceil(tracks.length / QUEUE_PAGE_SIZE);
		const page = clampQueuePage(view.page, totalPages);
		await interaction.update({
			components: [queueList({ player, page, totalPages, authorId: view.ownerId })],
			flags: [MessageFlags.IsComponentsV2]
		});
	}

	private async handleRemove(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, view: Extract<QueueButtonView, { action: 'rm' }>) {
		// A fast double click would otherwise splice the same index twice.
		const key = interaction.message?.id ?? `${interaction.channelId}:${interaction.user.id}`;
		if (this.mutating.has(key)) {
			await interaction.deferUpdate().catch(() => null);
			return;
		}
		this.mutating.add(key);
		try {
			await interaction.deferUpdate();
			if (view.token === null) return;
			let currentIndex: number;
			try {
				currentIndex = resolveQueueSelection(player, view.token);
			} catch (error) {
				if (!(error instanceof UserError)) throw error;
				await interaction.editReply({ components: [errorView(error.message)], flags: [MessageFlags.IsComponentsV2] }).catch(() => null);
				return;
			}
			try {
				await this.container.queueControl.remove(actorFromMember(interaction.member), currentIndex);
			} catch (error) {
				if (!(error instanceof AppError)) throw error;
				await interaction.editReply({ components: [errorView(error.message)], flags: [MessageFlags.IsComponentsV2] }).catch(() => null);
				return;
			}

			const remaining = getUserQueuedTracks(player);
			const totalPages = Math.max(1, Math.ceil(remaining.length / QUEUE_PAGE_SIZE));
			const page = clampQueuePage(view.page, totalPages);

			await interaction
				.editReply({
					components: [remaining.length === 0 ? queueEmpty() : queueList({ player, page, totalPages, authorId: view.ownerId })],
					flags: [MessageFlags.IsComponentsV2],
					allowedMentions: { roles: [], users: [] }
				})
				.catch(() => null);
		} finally {
			this.mutating.delete(key);
		}
	}

	private async handleJumpTo(interaction: ButtonInteraction<'cached'>, player: CustomPlayer, trackIndex: number) {
		// trackStart가 새 컨트롤러를 보내므로 대기열 목록만 새로고침한다.
		await interaction.deferUpdate();
		await this.container.music.skipNow(actorFromMember(interaction.member), { to: trackIndex + 1 });

		const remaining = getUserQueuedTracks(player);
		const totalPages = Math.max(1, Math.ceil(remaining.length / QUEUE_PAGE_SIZE));
		await interaction
			.editReply({
				components: [remaining.length === 0 ? queueEmpty() : queueList({ player, page: 1, totalPages, authorId: interaction.user.id })],
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { roles: [], users: [] }
			})
			.catch(() => null);
	}

	private async handleShuffle(
		interaction: ButtonInteraction<'cached'>,
		player: CustomPlayer,
		view: Extract<QueueButtonView, { action: 'shuffle' }>
	) {
		await interaction.deferUpdate();
		try {
			await this.container.queueControl.shuffle(actorFromMember(interaction.member), { source: 'queue-view' });
		} catch (error) {
			if (!(error instanceof AppError)) throw error;
			await interaction.followUp({
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2],
				components: [errorView(error.message)]
			});
			return;
		}
		const remaining = getUserQueuedTracks(player);
		const totalPages = Math.max(1, Math.ceil(remaining.length / QUEUE_PAGE_SIZE));
		const page = clampQueuePage(view.page, totalPages);
		await interaction
			.editReply({
				components: [remaining.length === 0 ? queueEmpty() : queueList({ player, page, totalPages, authorId: view.ownerId })],
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { roles: [], users: [] }
			})
			.catch(() => null);
	}

	private async handleClear(interaction: ButtonInteraction<'cached'>, player: CustomPlayer) {
		await interaction.deferUpdate();
		const count = getUserQueuedTracks(player).length;
		if (count === 0) {
			await interaction.editReply({ components: [queueEmpty()], flags: [MessageFlags.IsComponentsV2] }).catch(() => null);
			return;
		}
		const result = await confirmInFollowUp(interaction, {
			title: '대기열을 비울까요?',
			body: `대기열에 있는 ${count}곡이 모두 사라지고 되돌릴 수 없어요.`,
			confirmLabel: '비우기',
			confirmStyle: 'danger'
		});
		if (!result.confirmed) return;
		try {
			await this.container.queueControl.clear(actorFromMember(interaction.member), { source: 'queue-view' });
		} catch (error) {
			if (!(error instanceof AppError)) throw error;
			await result.finish(errorView(error.message));
			return;
		}
		await result.finish(notice(`${emoji('trash')} 대기열의 **${count}곡**을 모두 비웠어요.`));
		await interaction.editReply({ components: [queueEmpty()], flags: [MessageFlags.IsComponentsV2] }).catch(() => null);
	}
}
