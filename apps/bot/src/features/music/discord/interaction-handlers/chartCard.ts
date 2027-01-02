import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MUSIC_CHARTS, musicChartIdSchema, type MusicChart, type MusicChartEntry, type MusicChartId } from '@sirubot/utils/charts';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { commandLabel } from '../../../../lib/commandMention.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { escapeText } from '../../../../lib/escapeText.ts';
import { josa } from '../../../../lib/josa.ts';
import { notice } from '../../../../lib/notice.ts';
import { openerOnlyMessage } from '../../../../lib/ownerOnlyFilter.ts';
import { truncateText } from '../../../../lib/text.ts';
import { chartId } from '../customIds.ts';
import { assertNodeAvailable } from '../utils/nodeGate.ts';
import { playChart } from '../utils/playChart.ts';
import { assertMusicChannel } from '../utils/playGate.ts';
import { chartSongValue, chartView } from '../views/chart.ts';

type CardComponent = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
type CardAction = { chart: MusicChartId } & ({ kind: 'show'; page: number } | { kind: 'count'; count: number } | { kind: 'song'; song: string });

function pickSong({ entries }: MusicChart, song: string): MusicChartEntry {
	const entry = entries.find((candidate) => chartSongValue(candidate) === song);
	if (!entry) throw new AppError('not_found', `${emoji('warning')} 그 사이에 차트에서 빠진 곡이에요.`, { ephemeral: true });
	return entry;
}

/** 채널에 올린 차트 카드예요. 재생은 누구나, 차트나 쪽 바꾸기는 올린 사람만 해요. */
export default class ChartCardHandler extends InteractionHandler {
	private readonly playing = new Set<string>();

	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.MessageComponent });
	}

	public override parse(interaction: ButtonInteraction | StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = chartId.decode(interaction.customId);
		if (!decoded) return this.none();
		if (decoded.action === 'play') return this.some<CardAction>({ kind: 'count', chart: decoded.chart, count: decoded.count });
		if (decoded.action === 'page') return this.some<CardAction>({ kind: 'show', chart: decoded.chart, page: decoded.page });
		const picked = interaction.isStringSelectMenu() ? interaction.values[0] : undefined;
		if (!picked) return this.none();
		if (decoded.action === 'song') return this.some<CardAction>({ kind: 'song', chart: decoded.chart, song: picked });
		const chart = musicChartIdSchema.safeParse(picked);
		return chart.success ? this.some<CardAction>({ kind: 'show', chart: chart.data, page: 1 }) : this.none();
	}

	public async run(interaction: CardComponent, action: CardAction) {
		if (action.kind === 'show') await this.show(interaction, action.chart, action.page);
		else if (action.kind === 'count') await this.play(interaction, action.chart, 'count', ({ entries }) => entries.slice(0, action.count));
		else await this.play(interaction, action.chart, action.song, (chart) => [pickSong(chart, action.song)]);
	}

	private async show(interaction: CardComponent, id: MusicChartId, page: number) {
		const openerId = interaction.message.interactionMetadata?.user.id;
		if (openerId && openerId !== interaction.user.id) {
			await interaction.reply({
				components: [errorView(openerOnlyMessage(commandLabel('chart')))],
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
			});
			return;
		}
		await interaction.deferUpdate();
		const chart = await this.container.crawler.fetchChart(id);
		await interaction.editReply({ components: [chartView(chart, page)], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	}

	private async play(interaction: CardComponent, id: MusicChartId, target: string, choose: (chart: MusicChart) => MusicChartEntry[]) {
		await interaction.deferUpdate();
		const key = `${interaction.message.id}:${interaction.user.id}:${target}`;
		if (this.playing.has(key)) return;
		this.playing.add(key);
		try {
			await assertMusicChannel(interaction);
			assertNodeAvailable();
			const chart = await this.container.crawler.fetchChart(id);
			const entries = choose(chart);
			const added = await playChart(interaction, entries);
			const what = entries.length === 1 ? `**${escapeText(truncateText(entries[0]!.title, 50))}**` : `**${added}곡**`;
			await interaction.followUp({
				components: [
					notice(
						`${emoji('chart')} ${interaction.user}님이 ${MUSIC_CHARTS[id].label}에서 ${what}${entries.length === 1 ? josa(entries[0]!.title, '을/를') : '을'} 넣었어요.`
					)
				],
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { parse: [] }
			});
		} finally {
			this.playing.delete(key);
		}
	}
}
