import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MUSIC_CHARTS, musicChartIdSchema, type MusicChartId } from '@sirubot/utils/charts';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { commandLabel } from '../../../../lib/commandMention.ts';
import { errorView } from '../../../../lib/errorView.ts';
import { notice } from '../../../../lib/notice.ts';
import { openerOnlyMessage } from '../../../../lib/ownerOnlyFilter.ts';
import { chartId } from '../customIds.ts';
import { assertNodeAvailable } from '../utils/nodeGate.ts';
import { playChart } from '../utils/playChart.ts';
import { assertMusicChannel } from '../utils/playGate.ts';
import { chartView } from '../views/chart.ts';

type CardComponent = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
type CardAction = { chart: MusicChartId; count?: number };

/** 채널에 올린 차트 카드예요. 재생은 누구나, 차트 바꾸기는 올린 사람만 해요. */
export default class ChartCardHandler extends InteractionHandler {
	private readonly playing = new Set<string>();

	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.MessageComponent });
	}

	public override parse(interaction: ButtonInteraction | StringSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const decoded = chartId.decode(interaction.customId);
		if (decoded?.action === 'play') return this.some<CardAction>({ chart: decoded.chart, count: decoded.count });
		if (decoded?.action !== 'pick' || !interaction.isStringSelectMenu()) return this.none();
		const chart = musicChartIdSchema.safeParse(interaction.values[0]);
		return chart.success ? this.some<CardAction>({ chart: chart.data }) : this.none();
	}

	public async run(interaction: CardComponent, { chart, count }: CardAction) {
		if (count === undefined) await this.show(interaction, chart);
		else await this.play(interaction, chart, count);
	}

	private async show(interaction: CardComponent, id: MusicChartId) {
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
		await interaction.editReply({ components: [chartView(chart)], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	}

	private async play(interaction: CardComponent, id: MusicChartId, count: number) {
		await interaction.deferUpdate();
		const key = `${interaction.message.id}:${interaction.user.id}`;
		if (this.playing.has(key)) return;
		this.playing.add(key);
		try {
			await assertMusicChannel(interaction);
			assertNodeAvailable();
			const chart = await this.container.crawler.fetchChart(id);
			const added = await playChart(interaction, chart.entries.slice(0, count));
			await interaction.followUp({
				components: [notice(`${emoji('chart')} ${interaction.user}님이 ${MUSIC_CHARTS[id].label}에서 **${added}곡**을 넣었어요.`)],
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { parse: [] }
			});
		} finally {
			this.playing.delete(key);
		}
	}
}
