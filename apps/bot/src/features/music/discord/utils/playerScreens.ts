import { container } from '@sapphire/framework';
import { MessageFlags } from 'discord.js';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import type { PlayerScreen } from '../customIds.ts';
import { openLyrics } from '../managers/lyricsSession.ts';
import { openPlaylistPanel } from '../managers/playlistSession.ts';
import { openRecommendations } from '../managers/recommendSession.ts';
import { openTrackSave } from '../managers/trackSaveSession.ts';
import { filterView } from '../views/filter.ts';
import { seekModal, volumeModal } from '../views/playerMenu.ts';
import type { ControllerInteraction } from './controllerRefresh.ts';
import { GUARD_MESSAGES, guardPlayerAccess, replyGuardError } from './interactionGuards.ts';
import { openRecentTracks } from './panelIdleActions.ts';

/** 더 보기에서 고른 화면을 새로 열어요. 권한은 화면마다 여기서 확인해요. */
export async function openPlayerScreen(interaction: ControllerInteraction, screen: PlayerScreen, player: CustomPlayer | undefined): Promise<void> {
	switch (screen) {
		case 'recent':
			await openRecentTracks(interaction);
			return;
		case 'playlist':
			await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
			await openPlaylistPanel(interaction);
			return;
		case 'lyrics':
		case 'save':
		case 'recommend': {
			const current = player?.queue.current;
			if (!player || !current) {
				await replyGuardError(interaction, GUARD_MESSAGES.noPlayer());
				return;
			}
			if (screen === 'save') await openTrackSave(interaction, current);
			else if (screen === 'recommend') await openRecommendations(interaction, player, current);
			else {
				await interaction.deferReply();
				await openLyrics(interaction);
			}
			return;
		}
		case 'filter':
			if (await guardPlayerAccess(interaction, player, { dj: true })) await openFilter(interaction);
			return;
		case 'seek':
		case 'volume':
			if (!(await guardPlayerAccess(interaction, player, { dj: true }))) return;
			await interaction.showModal(screen === 'seek' ? seekModal() : volumeModal(await volumeLevels(interaction.guildId)));
	}
}

async function openFilter(interaction: ControllerInteraction): Promise<void> {
	const { filters } = container;
	const state = filters.getState(interaction.guildId);
	if (!state) return;
	const userId = interaction.user.id;
	await interaction.reply({
		components: [filterView({ state, presetOwner: { userId, presets: await filters.listUserEqPresets(userId) } })],
		flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
	});
}

async function volumeLevels(guildId: string) {
	const store = container.guildService;
	const [music, tts, duck] = await Promise.all([
		guildPlayback.getVolume(store, guildId),
		guildPlayback.getTtsVolume(store, guildId),
		guildPlayback.getTtsDuck(store, guildId)
	]);
	return { music, tts, duck: Math.round(duck * 100) };
}
