import type { ChartSong } from '@sirubot/utils/chartMatch';
import { musicChartIdSchema } from '@sirubot/utils/charts';
import type { FastifyInstance } from 'fastify';
import type { ChartStore } from '../services/chartStore.ts';

export function registerChartRoutes(
	fastify: FastifyInstance,
	store: Pick<ChartStore, 'get'>,
	encodedOf: (song: ChartSong) => string | undefined
): void {
	fastify.get<{ Params: { id: string } }>('/v1/charts/:id', async (request, reply) => {
		const id = musicChartIdSchema.safeParse(request.params.id);
		if (!id.success) return reply.code(404).send({ error: 'unknown_chart', message: '없는 차트예요.' });
		const chart = store.get(id.data);
		if (!chart) return reply.code(503).send({ error: 'chart_unavailable', message: '지금은 차트를 불러올 수 없어요.' });
		return { ...chart, entries: chart.entries.map((entry) => ({ ...entry, encoded: encodedOf(entry) })) };
	});
}
