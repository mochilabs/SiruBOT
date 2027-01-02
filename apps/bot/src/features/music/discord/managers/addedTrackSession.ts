import { container } from '@sapphire/framework';
import { emoji, PLAYER_WEB_CODE_SEARCH_EMPTY } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type RepliableInteraction, type StringSelectMenuInteraction } from 'discord.js';
import type { Player, Track } from 'lavalink-client';
import { AppError } from '../../../../lib/appError.ts';
import { createComponentSession, type ComponentSession } from '../../../../lib/componentSession.ts';
import { replyComponentError } from '../../../../lib/componentErrors.ts';
import { josa } from '../../../../lib/josa.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { actorFromMember } from '../../application/actor.ts';
import { getUserQueuedTracks } from '../../lavalink/autoPlayRelated.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { ensureTrackUid } from '../../lavalink/queue/queueWrapper.ts';
import { addedTrackId } from '../customIds.ts';
import { saveToFavorites } from '../utils/favorites.ts';
import type { PlayTrack } from '../utils/playFeedback.ts';
import { RESULT_LIMIT } from '../utils/searchSelect.ts';
import { addedTrackCard, isPlaySearchPlatform, trackAdded, trackAddedProps, trackChoicesView, type PlaySearchPlatform } from '../views/play.ts';
import { listenerIdsOf } from './voteSkip.ts';

const CARD_LIFETIME_MS = 10 * 60_000;
const CHOICE_LIFETIME_MS = 3 * 60_000;

const TOO_LATE_MESSAGE = '이미 지나간 곡이라 바꿀 수 없어요.';

export interface AddedTrackOptions {
	player: Player;
	track: PlayTrack;
	/** 검색어로 넣은 곡만 다른 결과로 바꿀 수 있어요. 링크로 넣었으면 null이에요. */
	search: { query: string; platform: PlaySearchPlatform } | null;
}

const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

export async function showAddedTrack(interaction: RepliableInteraction<'cached'>, options: AddedTrackOptions): Promise<void> {
	const { player, search } = options;
	let track = options.track as Track;
	let props = trackAddedProps(player, track);

	const card = () =>
		addedTrackCard(props, { canChange: search !== null, canPlayNext: props.queued && (props.position ?? 1) > 1, canCancel: props.queued });
	const redraw = async (next: Track) => {
		track = next;
		props = trackAddedProps(player, track);
		await interaction.editReply({ components: [card()], ...V2 });
	};

	const cancel = async (button: ButtonInteraction<'cached'>, session: ComponentSession) => {
		await button.deferUpdate();
		const outcome = await container.queueControl.withdrawOwn(actorFromMember(button.member), ensureTrackUid(track));
		if (outcome !== 'changed') {
			throw new AppError(
				'conflict',
				outcome === 'playing'
					? `${emoji('info')} 이미 재생 중이에요. 플레이어의 ${emoji('arrow_forward')} 버튼으로 넘겨 주세요.`
					: `${emoji('info')} ${TOO_LATE_MESSAGE}`
			);
		}
		session.settle();
		const title = truncateText(track.info.title, 100);
		await interaction.editReply({ components: [notice(`${emoji('trash')} **${title}**${josa(title, '을/를')} 대기열에서 뺐어요.`)], ...V2 });
		container.playerNotifier.updateController(player as CustomPlayer);
	};

	const playNext = async (button: ButtonInteraction<'cached'>) => {
		await button.deferUpdate();
		const index = getUserQueuedTracks(player).indexOf(track);
		if (index < 0) throw new AppError('conflict', `${emoji('info')} 이미 재생 중이거나 대기열에서 빠진 곡이에요.`);
		await container.queueControl.move(actorFromMember(button.member), index, 0, { source: 'added-track', uid: ensureTrackUid(track) });
		await redraw(track);
		container.playerNotifier.updateController(player as CustomPlayer);
	};

	const message = await interaction.editReply({ components: [card()], ...V2 });
	createComponentSession<ButtonInteraction<'cached'>>(message, {
		filter: (component) => addedTrackId.decode(component.customId) !== null,
		time: CARD_LIFETIME_MS,
		logger: container.logger,
		onCollect: async (button, session) => {
			const action = addedTrackId.decode(button.customId)?.action;
			try {
				if (action === 'favorite') await saveToFavorites(button, track);
				else if (button.user.id !== interaction.user.id) {
					throw new AppError('forbidden', `${emoji('error')} 노래를 넣은 사람만 누를 수 있어요.`);
				} else if (action === 'cancel') await cancel(button, session);
				else if (action === 'next') await playNext(button);
				else if (action === 'change' && search) await openTrackChoices(button, { player, search, getTrack: () => track, onReplaced: redraw });
			} catch (error) {
				await replyComponentError(button, error);
			}
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [trackAdded(props)], ...V2 }).catch(() => null);
		}
	});
}

interface TrackChoicesOptions {
	player: Player;
	search: { query: string; platform: PlaySearchPlatform };
	getTrack: () => Track;
	onReplaced: (track: Track) => Promise<void>;
}

async function openTrackChoices(button: ButtonInteraction<'cached'>, { player, search, getTrack, onReplaced }: TrackChoicesOptions) {
	await button.deferReply({ flags: [MessageFlags.Ephemeral] });
	let platform = search.platform;
	let tracks: PlayTrack[] = [];

	const load = async () => {
		const found = await container.musicPlay
			.preview(actorFromMember(button.member), {
				query: search.query,
				platform,
				requester: { id: button.user.id, username: button.user.username }
			})
			.catch((error: unknown) => {
				if (error instanceof AppError && error.code === PLAYER_WEB_CODE_SEARCH_EMPTY) return { tracks: [] };
				throw error;
			});
		tracks = found.tracks.filter((candidate) => candidate.info.identifier !== getTrack().info.identifier).slice(0, RESULT_LIMIT);
		return button.editReply({ components: [trackChoicesView({ query: search.query, tracks, platform })], ...V2 });
	};

	const replaceWith = async (select: StringSelectMenuInteraction<'cached'>, picked: Track) => {
		const actor = actorFromMember(select.member);
		const outcome = await container.queueControl.replaceOwn(actor, ensureTrackUid(getTrack()), picked);
		if (outcome === 'gone') throw new AppError('conflict', `${emoji('info')} ${TOO_LATE_MESSAGE}`);
		if (outcome === 'playing') {
			await container.voteSkip.request({ requestId: select.id, actor, listenerIds: listenerIdsOf(select.member) });
		}
		await onReplaced(picked);
		await button.deleteReply().catch(() => null);
		container.playerNotifier.updateController(player as CustomPlayer);
	};

	const message = await load();
	createComponentSession<StringSelectMenuInteraction<'cached'>>(message, {
		owner: { userId: button.user.id },
		time: CHOICE_LIFETIME_MS,
		logger: container.logger,
		onCollect: async (select, session) => {
			await select.deferUpdate();
			const [value] = select.values;
			try {
				if (addedTrackId.decode(select.customId)?.action === 'platform') {
					if (!isPlaySearchPlatform(value)) return;
					platform = value;
					await load();
					return;
				}
				const picked = tracks[Number(value)] as Track | undefined;
				if (picked && session.settle()) await replaceWith(select, picked);
			} catch (error) {
				await replyComponentError(select, error);
			}
		},
		onTimeout: async () => {
			await button.deleteReply().catch(() => null);
		}
	});
}
