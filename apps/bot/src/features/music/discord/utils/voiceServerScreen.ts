import { currentThemePreset } from '@sirubot/utils';
import { AttachmentBuilder, MessageFlags, type ButtonInteraction, type MenuActionItemInteraction } from 'discord.js';
import type { DataApiClient } from '../../../../services/dataApiClient.ts';
import { formatDayHourMinute } from '../../../../lib/uptime.ts';
import type { VoiceServerHistory } from '../../application/voiceServerHistory.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { voiceServerView } from '../views/voiceServer.ts';

const VOICE_SERVER_IMAGE = 'voice-server.png';

export interface VoiceServerScreenDeps {
	voiceServerHistory: Pick<VoiceServerHistory, 'recent'>;
	dataApi: Pick<DataApiClient, 'renderVoiceServerCard'>;
}

export async function openVoiceServerScreen(
	interaction: ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'>,
	player: CustomPlayer,
	deps: VoiceServerScreenDeps
): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const { node } = player;
	const samples = deps.voiceServerHistory.recent(node);
	// 방금 켜져서 점이 하나뿐이면 그릴 선이 없어요.
	const image =
		samples.length > 1 ? await deps.dataApi.renderVoiceServerCard({ themePreset: currentThemePreset(), samples }).catch(() => null) : null;
	await interaction.editReply({
		components: [
			voiceServerView({
				nodeId: node.id,
				connected: node.connected,
				now: samples.at(-1)!,
				uptime: node.connected && node.stats?.uptime ? formatDayHourMinute(node.stats.uptime / 1000) : null,
				imageName: image && VOICE_SERVER_IMAGE
			})
		],
		files: image ? [new AttachmentBuilder(image, { name: VOICE_SERVER_IMAGE })] : [],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}
