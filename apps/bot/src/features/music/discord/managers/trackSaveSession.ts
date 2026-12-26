import { randomUUID } from 'node:crypto';
import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import type { Track } from 'lavalink-client';
import { createComponentSession, type ComponentSession } from '../../../../lib/componentSession.ts';
import { expiredScreen } from '../../../../lib/expiredScreen.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { libraryId, trackSaveId } from '../customIds.ts';
import { playlistErrorMessage } from '../utils/playlistError.ts';
import { playlistCreateInput, playlistCreateModal } from '../views/playlist.ts';
import { trackSaveView, type SaveTarget } from '../views/trackSave.ts';

const MAX_TARGETS = 25;
const SAVE_FAILED = '담지 못했어요. 잠시 후 다시 시도해 주세요.';

/** 고르는 사이 곡이 넘어가도 창을 연 순간의 곡을 담아요. */
export async function openTrackSave(interaction: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>, track: Track): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await chooseSaveTarget(interaction, track);
}

/** 이미 답한 메시지를 담을 목록을 고르는 화면으로 바꿔요. */
export async function chooseSaveTarget(
	interaction: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>,
	track: Track,
	{ inFavorites = false } = {}
): Promise<void> {
	const userId = interaction.user.id;
	const favorites = await container.playlistService.getOrCreateFavoritesPlaylist(userId);
	const playlists = await container.playlistService.getUserPlaylists(userId);
	const targets: SaveTarget[] = playlists
		.filter(({ id }) => !inFavorites || id !== favorites.id)
		.sort((a, b) => Number(b.id === favorites.id) - Number(a.id === favorites.id))
		.slice(0, MAX_TARGETS)
		.map((playlist) => ({ id: playlist.id, name: playlist.name, trackCount: playlist._count.tracks }));

	const show = (components: [ReturnType<typeof notice>]) =>
		interaction.editReply({ components, flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	const message = await show([trackSaveView(track, targets, { inFavorites })]);

	const save = async (name: string, session: ComponentSession) => {
		await container.playlistService.addTrack(userId, name, track);
		session.settle();
		const title = truncateText(track.info.title, 100);
		await show([notice(`${emoji('inbox_tray')} **${name}**에 담았어요, ${title}`)]);
	};
	const showError = (error: unknown) =>
		show([trackSaveView(track, targets, { inFavorites, feedback: `${emoji('error')} ${playlistErrorMessage(error, SAVE_FAILED)}` })]);

	const createAndSave = async (button: ButtonInteraction<'cached'>, session: ComponentSession) => {
		const formId = libraryId.encode('form', { formId: randomUUID() });
		await button.showModal(playlistCreateModal(formId));
		const submitted = await button
			.awaitModalSubmit({ time: 120_000, filter: (submission) => submission.user.id === userId && submission.customId === formId })
			.catch(() => null);
		if (!submitted) return;
		await submitted.deferUpdate();
		if (session.settled) return;
		try {
			const { name, description } = playlistCreateInput(submitted);
			const playlist = await container.playlistService.createPlaylist(userId, name, description);
			await save(playlist.name, session);
		} catch (error) {
			await showError(error);
		}
	};

	createComponentSession(message, {
		owner: { userId },
		time: 10 * 60_000,
		logger: container.logger,
		onCollect: async (component, session) => {
			if (!component.inCachedGuild()) return;
			const action = trackSaveId.decode(component.customId)?.action;
			if (action === 'create' && component.isButton()) {
				await createAndSave(component, session);
				return;
			}
			if (action !== 'pick' || !component.isStringSelectMenu()) return;
			await component.deferUpdate();
			const target = targets.find(({ id }) => id === component.values[0]);
			if (!target) return;
			await save(target.name, session).catch(showError);
		},
		onTimeout: async () => {
			// 다시 열면 그사이 바뀐 곡을 담을 수 있어서 [다시 열기]를 두지 않아요.
			await show([expiredScreen()]).catch(() => null);
		}
	});
}
