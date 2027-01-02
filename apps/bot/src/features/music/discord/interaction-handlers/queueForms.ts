import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { ModalSubmitInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { josa } from '../../../../lib/josa.ts';
import { parsePage } from '../../../../lib/pageJump.ts';
import { truncateText } from '../../../../lib/text.ts';
import { actorFromMember } from '../../application/actor.ts';
import { assertSafeMusicQuery } from '../../application/queryGuard.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { guardPlayerAccess } from '../utils/interactionGuards.ts';
import { assertMusicChannel, ensurePlayable } from '../utils/playGate.ts';
import { requestPlay } from '../utils/playRequest.ts';
import { moveQueuedTrack, redrawQueue } from '../utils/queueActions.ts';
import { decodeQueueFormId, queueViewId, type QueueFormView } from '../utils/queueViewId.ts';
import { queuePageOf, queuePages } from '../views/queue.ts';
import { SONG_QUERY_FIELD } from '../views/search.ts';

export default class QueueFormsHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.ModalSubmit });
	}

	public override parse(interaction: ModalSubmitInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const view = decodeQueueFormId(interaction.customId);
		return view ? this.some(view) : this.none();
	}

	public async run(interaction: ModalSubmitInteraction<'cached'>, view: QueueFormView) {
		if (view.action === 'addForm') await this.add(interaction);
		else if (view.action === 'pageForm') await this.turnPage(interaction);
		else await this.move(interaction, view.token);
	}

	private async turnPage(interaction: ModalSubmitInteraction<'cached'>) {
		const player = this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
		const page = parsePage(interaction.fields.getTextInputValue(queueViewId.encode('pageNumber')), queuePages(player));
		await interaction.deferUpdate();
		await redrawQueue(interaction, player, { page });
	}

	private async add(interaction: ModalSubmitInteraction<'cached'>) {
		const query = interaction.fields.getTextInputValue(SONG_QUERY_FIELD).trim();
		assertSafeMusicQuery(query);
		await assertMusicChannel(interaction);
		if (!(await ensurePlayable(interaction, (button) => requestPlay(button, { query })))) return;

		await interaction.deferUpdate();
		const { player, queued } = await this.container.musicPlay.play(
			actorFromMember(interaction.member),
			{
				query,
				platform: 'ytsearch',
				requester: { id: interaction.user.id, username: interaction.user.username },
				textChannelId: interaction.channelId
			},
			{ kind: 'all' }
		);
		const title = truncateText(queued[0]!.info.title, 100);
		const added = queued.length === 1 ? `**${title}**${josa(title, '을/를')}` : `**${queued.length}곡**을`;
		await redrawQueue(interaction, player as CustomPlayer, {
			page: queuePageOf(getUserQueuedTracks(player).length - 1),
			feedback: `${emoji('success')} ${added} 추가했어요.`
		});
	}

	private async move(interaction: ModalSubmitInteraction<'cached'>, token: string) {
		const player = await guardPlayerAccess(interaction, this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined, {
			dj: true
		});
		if (!player) return;
		const total = getUserQueuedTracks(player).length;
		const typed = interaction.fields
			.getTextInputValue(queueViewId.encode('movePosition'))
			.trim()
			.replace(/^#|번째?$/g, '');
		const position = Number(typed);
		if (!/^\d+$/.test(typed) || position < 1 || position > total) {
			throw new AppError('invalid_input', `${emoji('error')} **1**부터 **${total}**까지 숫자로 입력해 주세요.`, { ephemeral: true });
		}
		await interaction.deferUpdate();
		await moveQueuedTrack(interaction, player, token, position);
	}
}
