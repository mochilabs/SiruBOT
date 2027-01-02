import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MUSIC_CHARTS, musicChartIdSchema } from '@sirubot/utils/charts';
import { MessageFlags, type ButtonInteraction, type RepliableInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { expiredScreen } from '../../../../lib/expiredScreen.ts';
import { notice } from '../../../../lib/notice.ts';
import { chartId } from '../customIds.ts';
import { assertNodeAvailable } from '../utils/nodeGate.ts';
import { assertMusicChannel } from '../utils/playGate.ts';
import { chartView } from '../views/chart.ts';

const SESSION_MS = 10 * 60_000;
const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

/** 새 답장으로 차트를 열어요. 연 사람만 봐요. */
export async function openCharts(interaction: RepliableInteraction<'cached'>): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	let chart = await container.crawler.fetchChart('melon');
	const message = await interaction.editReply({ components: [chartView(chart)], ...V2 });

	let busy = false;
	createComponentSession<ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>>(message, {
		owner: { userId: interaction.user.id },
		time: SESSION_MS,
		logger: container.logger,
		onCollect: async (component, session) => {
			await component.deferUpdate();
			if (busy) return;
			busy = true;
			try {
				const picked = chartId.decode(component.customId);
				if (picked?.action === 'pick' && component.isStringSelectMenu()) {
					chart = await container.crawler.fetchChart(musicChartIdSchema.parse(component.values[0]));
					await interaction.editReply({ components: [chartView(chart)], ...V2 });
				} else if (picked?.action === 'play') {
					await assertMusicChannel(component);
					assertNodeAvailable();
					const tracks = chart.entries.slice(0, picked.count).map((entry) => container.chartTracks.toSavedTrack(entry));
					const { message: result } = await container.playlistPlayback.playSavedTracksProgressive(component, tracks);
					session.settle();
					await interaction.editReply({ components: [notice(`### ${emoji('chart')} ${MUSIC_CHARTS[chart.id].label}\n${result}`)], ...V2 });
				}
			} finally {
				busy = false;
			}
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [expiredScreen()], ...V2 }).catch(() => null);
		}
	});
}
