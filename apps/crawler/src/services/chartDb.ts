import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@sirubot/prisma';
import { musicChartSchema, type MusicChart } from '@sirubot/utils/charts';

export interface ChartDb {
	load(): Promise<MusicChart[]>;
	save(chart: MusicChart): Promise<void>;
	close(): Promise<void>;
}

/** 첫 쿼리 때 연결해요. DB가 꺼져 있어도 crawler는 켜지고, 다음 저장 때 다시 시도해요. */
export function createChartDb(connectionString: string): ChartDb {
	const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
	return {
		async load() {
			const rows = await db.musicChart.findMany();
			// 없앤 차트나 예전 모양의 행은 건너뛰어요.
			return rows.flatMap(({ id, fetchedAt, entries }) => {
				const chart = musicChartSchema.safeParse({ id, fetchedAt: fetchedAt.getTime(), entries });
				return chart.success ? [chart.data] : [];
			});
		},
		async save({ id, fetchedAt, entries }) {
			const data = { fetchedAt: new Date(fetchedAt), entries };
			await db.musicChart.upsert({ where: { id }, create: { id, ...data }, update: data });
		},
		close: () => db.$disconnect()
	};
}
