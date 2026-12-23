import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags } from 'discord.js';
import type { Track } from 'lavalink-client';
import { josa } from '../../../../lib/josa.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import type { ControllerInteraction } from './controllerRefresh.ts';

export async function saveToFavorites(interaction: ControllerInteraction, track: Track): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const { name } = await container.playlistService.getOrCreateFavoritesPlaylist(interaction.user.id);
	await container.playlistService.addTrack(interaction.user.id, name, track);
	const title = truncateText(track.info.title, 100);
	await interaction.editReply({
		components: [notice(`${emoji('heart')} **${title}**${josa(title, '을/를')} ${name}에 담았어요.`)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}
