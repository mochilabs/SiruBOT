import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MUSIC_CHARTS, musicChartIdSchema, type MusicChartEntry } from '@sirubot/utils/charts';
import { MessageFlags, type ButtonInteraction, type RepliableInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { expiredScreen } from '../../../../lib/expiredScreen.ts';
import { notice } from '../../../../lib/notice.ts';
import { chartId } from '../customIds.ts';
import { assertNodeAvailable } from '../utils/nodeGate.ts';
import { assertMusicChannel } from '../utils/playGate.ts';
import { chartView } from '../views/chart.ts';

const SESSION_MS = 10 * 60_000;
/** 1위 곡의 영상이 없으면 그다음 곡부터 틀어요. */
const FIRST_SONG_TRIES = 5;
const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

/** 첫 곡만 영상을 찾아 틀고, 나머지는 제목만 대기열에 넣어요. 영상은 차례가 되기 직전에 찾아요. */
async function playChart(
	component: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>,
	entries: MusicChartEntry[]
): Promise<number> {
	let used = 0;
	await container.playlistPlayback.playSavedTracks(component, [
		{
			track: { title: entries[0]!.title, url: '', source: 'youtube' },
			resolve: async (node, requester) => {
				while (used < Math.min(entries.length, FIRST_SONG_TRIES)) {
					const track = await container.chartTracks.find(entries[used++]!, node, requester);
					if (track) return track;
				}
				return undefined;
			}
		}
	]);
	const rest = entries.slice(used);
	const player = container.audio.getPlayer(component.guildId);
	if (!player || rest.length === 0) return 1;
	const requester = { id: component.user.id, username: component.user.username };
	const tracks = await container.chartTracks.createTracks(rest, requester, player.node);
	if (tracks.length > 0) await container.audioService.enqueueTrack(player, tracks);
	container.playerNotifier.updateController(player);
	return tracks.length + 1;
}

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
					const added = await playChart(component, chart.entries.slice(0, picked.count));
					session.settle();
					const title = `### ${emoji('chart')} ${MUSIC_CHARTS[chart.id].label}`;
					await interaction.editReply({ components: [notice(`${title}\n**${added}곡**을 대기열에 추가했어요.`)], ...V2 });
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
