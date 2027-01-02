import { container } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction, type RepliableInteraction } from 'discord.js';
import * as guildChannels from '../../../services/guildSettings/channels.ts';
import type { PlayerScreenInteraction } from '../lavalink/player/playerNotifier.ts';
import { openPlaylistPanel } from './managers/playlistSession.ts';
import { assertNodeAvailable } from './utils/nodeGate.ts';
import { assertMusicChannel } from './utils/playGate.ts';
import { songSearchModal } from './views/search.ts';

/** 새 답장으로 지금 나오는 곡을 모두에게, 없으면 빈 플레이어를 누른 사람에게만 보여줘요. */
export async function openPlayer(interaction: PlayerScreenInteraction & { guildId: string }): Promise<void> {
	assertNodeAvailable();
	const player = container.audio.getPlayer(interaction.guildId);
	if (!player?.queue.current) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await interaction.editReply({
			components: [await container.playerNotifier.idleView(interaction.guildId)],
			flags: [MessageFlags.IsComponentsV2]
		});
		return;
	}
	const panelChannelId = await guildChannels.getPanelChannel(container.guildService, interaction.guildId).catch(() => null);
	if (panelChannelId && panelChannelId === interaction.channelId) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	} else {
		await interaction.deferReply();
	}
	await container.playerNotifier.sendController(player, interaction);
}

/** 새 답장으로 내 보관함을 열어요. */
export async function openPlaylists(interaction: RepliableInteraction<'cached'>): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await openPlaylistPanel(interaction);
}

/** 노래 찾기 입력창을 열어요. 쓴 제목을 버리지 않게, 음악을 쓸 수 없는 채널이면 열기 전에 막아요. */
export async function openSongSearch(interaction: ButtonInteraction<'cached'>): Promise<void> {
	await assertMusicChannel(interaction);
	await interaction.showModal(songSearchModal());
}
