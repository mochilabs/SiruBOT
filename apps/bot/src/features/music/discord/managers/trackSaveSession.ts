import { randomUUID } from 'node:crypto';
import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import type { Track } from 'lavalink-client';
import { createComponentSession, type ComponentSession } from '../../../../lib/componentSession.ts';
import { josa } from '../../../../lib/josa.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { libraryId, trackSaveId } from '../customIds.ts';
import { playlistModalView } from '../views/playlist.ts';
import { trackSaveView, type SaveTarget } from '../views/trackSave.ts';
import { playlistErrorMessage } from './playlistSession.ts';

const MAX_TARGETS = 25;
const SAVE_FAILED = '담지 못했어요. 잠시 후 다시 시도해 주세요.';

/** 고르는 사이 곡이 넘어가도 창을 연 순간의 곡을 담아요. */
export async function openTrackSave(interaction: StringSelectMenuInteraction<'cached'>, track: Track): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const userId = interaction.user.id;
	const favorites = await container.playlistService.getOrCreateFavoritesPlaylist(userId);
	const playlists = await container.playlistService.getUserPlaylists(userId);
	const targets: SaveTarget[] = [...playlists]
		.sort((a, b) => Number(b.id === favorites.id) - Number(a.id === favorites.id))
		.slice(0, MAX_TARGETS)
		.map((playlist) => ({ id: playlist.id, name: playlist.name, trackCount: playlist._count.tracks }));

	const show = (components: [ReturnType<typeof notice>]) =>
		interaction.editReply({ components, flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	const message = await show([trackSaveView(track, targets)]);

	const save = async (name: string, session: ComponentSession) => {
		await container.playlistService.addTrack(userId, name, track);
		session.settle();
		const title = truncateText(track.info.title, 100);
		await show([notice(`${emoji('success')} **${title}**${josa(title, '을/를')} **${name}**에 담았어요.`)]);
	};
	const showError = (error: unknown) => show([trackSaveView(track, targets, `${emoji('error')} ${playlistErrorMessage(error, SAVE_FAILED)}`)]);

	const createAndSave = async (button: ButtonInteraction<'cached'>, session: ComponentSession) => {
		const formId = libraryId.encode('form', { formId: randomUUID() });
		await button.showModal(playlistModalView(formId, true));
		const submitted = await button
			.awaitModalSubmit({ time: 120_000, filter: (submission) => submission.user.id === userId && submission.customId === formId })
			.catch(() => null);
		if (!submitted) return;
		await submitted.deferUpdate();
		if (session.settled) return;
		try {
			const playlist = await container.playlistService.createPlaylist(
				userId,
				submitted.fields.getTextInputValue(libraryId.encode('formValue'))
			);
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
			await show([notice(`${emoji('hourglass')} 시간이 지나 담기를 닫았어요.`)]).catch(() => null);
		}
	});
}
