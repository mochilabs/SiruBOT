import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
import type { Track } from 'lavalink-client';
import { AppError } from '../../../../lib/appError.ts';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { josa } from '../../../../lib/josa.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { trackSaveId } from '../customIds.ts';
import { chooseSaveTarget } from '../managers/trackSaveSession.ts';
import { favoriteSavedView } from '../views/trackSave.ts';
import type { ControllerInteraction } from './controllerRefresh.ts';

const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

/** 즐겨찾기에 바로 담고, 그 자리에서 다른 목록에도 담을 수 있게 해요. */
export async function saveToFavorites(interaction: ControllerInteraction, track: Track): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const userId = interaction.user.id;
	const { name } = await container.playlistService.getOrCreateFavoritesPlaylist(userId);
	const added = await addUnlessSaved(userId, name, track);
	const title = truncateText(track.info.title, 100);
	const result = `${emoji('heart')} **${title}**${added ? `${josa(title, '을/를')} ${name}에 담았어요.` : `${josa(title, '은/는')} 이미 ${name}에 있어요.`}`;

	const message = await interaction.editReply({ components: [favoriteSavedView(result)], ...V2 });
	createComponentSession<ButtonInteraction<'cached'>>(message, {
		owner: { userId },
		time: 10 * 60_000,
		logger: container.logger,
		onCollect: async (button, session) => {
			if (trackSaveId.decode(button.customId)?.action !== 'other') return;
			session.settle();
			await button.deferUpdate();
			await chooseSaveTarget(button, track, { inFavorites: true });
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [notice(result)], ...V2 }).catch(() => null);
		}
	});
}

/** 이미 담긴 곡이어도 다른 목록에는 담을 수 있어야 해서 오류로 끝내지 않아요. */
async function addUnlessSaved(userId: string, name: string, track: Track): Promise<boolean> {
	try {
		await container.playlistService.addTrack(userId, name, track);
		return true;
	} catch (error) {
		if (error instanceof AppError && error.kind === 'conflict') return false;
		throw error;
	}
}
