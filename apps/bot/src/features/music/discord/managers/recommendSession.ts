import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type MenuActionItemInteraction, type StringSelectMenuInteraction } from 'discord.js';
import type { Track } from 'lavalink-client';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { expiredScreen } from '../../../../lib/expiredScreen.ts';
import { notice } from '../../../../lib/notice.ts';
import { findRecommendations } from '../../lavalink/autoPlayRelated.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { recommendId } from '../customIds.ts';
import { GUARD_MESSAGES, guardPlayerAccess, replyGuardError } from '../utils/interactionGuards.ts';
import { assertMusicChannel } from '../utils/playGate.ts';
import { recommendAdded } from '../views/related.ts';
import { recommendView } from '../views/recommend.ts';

const RECOMMEND_COUNT = 5;

type RecommendInteraction = ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;

export async function openRecommendations(interaction: RecommendInteraction, player: CustomPlayer, reference: Track): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showRecommendations(interaction, player, reference);
}

/** `deferUpdate`를 마친 상호작용의 메시지에 지금 나오는 곡으로 추천을 다시 열어요. */
export async function reopenRecommendations(interaction: ButtonInteraction<'cached'>): Promise<void> {
	const player = container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
	const current = player?.queue.current;
	if (player && current) await showRecommendations(interaction, player, current);
	else await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
}

async function showRecommendations(interaction: RecommendInteraction, player: CustomPlayer, reference: Track): Promise<void> {
	const shown = new Set<string>();
	const search = async () => {
		const tracks = await findRecommendations(container.lavalink, player, reference, {
			count: RECOMMEND_COUNT,
			requester: { id: interaction.user.id, username: interaction.user.username },
			exclude: shown
		});
		for (const track of tracks) shown.add(track.info.identifier);
		return tracks;
	};

	let tracks = await search();
	if (tracks.length === 0) {
		await interaction.editReply({
			components: [errorView(`${emoji('error')} 어울리는 곡을 찾지 못했어요. 유튜브 곡을 듣고 있을 때만 추천할 수 있어요.`)],
			flags: [MessageFlags.IsComponentsV2]
		});
		return;
	}

	const render = () => ({
		components: [recommendView(reference, tracks)],
		flags: [MessageFlags.IsComponentsV2] as const,
		allowedMentions: { parse: [] }
	});
	const message = await interaction.editReply(render());

	const enqueue = async (component: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>, picked: Track[]): Promise<boolean> => {
		await assertMusicChannel(component);
		const live = await guardPlayerAccess(component, container.audio.getPlayer(component.guildId) as CustomPlayer | undefined);
		if (!live) return false;
		await container.audioService.enqueueTrack(live, picked);
		await container.audioService.ensurePlayback(live);
		await interaction.editReply({
			components: [recommendAdded(picked.map((track) => track.info.title))],
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
		container.playerNotifier.updateController(live);
		return true;
	};

	let busy = false;
	createComponentSession(message, {
		owner: { userId: interaction.user.id },
		time: 10 * 60_000,
		logger: container.logger,
		onCollect: async (component, session) => {
			if (!component.inCachedGuild()) return;
			await component.deferUpdate();
			if (busy) return;
			busy = true;
			try {
				const action = recommendId.decode(component.customId)?.action;
				if (action === 'more') {
					const next = await search();
					if (next.length === 0) {
						await component.followUp({
							components: [notice(`${emoji('info')} 더 추천할 곡을 찾지 못했어요.`)],
							flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
						});
						return;
					}
					tracks = next;
					await interaction.editReply(render());
				} else if (action === 'all' && component.isButton()) {
					if (await enqueue(component, tracks)) session.settle();
				} else if (action === 'pick' && component.isStringSelectMenu()) {
					const picked = component.values.map((value) => tracks[Number(value)]).filter((track): track is Track => track !== undefined);
					if (picked.length > 0 && (await enqueue(component, picked))) session.settle();
				}
			} finally {
				busy = false;
			}
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [expiredScreen('recommend')], flags: [MessageFlags.IsComponentsV2] }).catch(() => null);
		}
	});
}
