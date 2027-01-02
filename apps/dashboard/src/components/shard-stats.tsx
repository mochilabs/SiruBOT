import { StatCard } from "@/components/data/stat-card";
import { Card } from "@/components/ui/card";
import type { ShardAggregateStats } from "@/lib/shard-api";

const CELL_CLASS = "bg-transparent shadow-none";

export function ShardStats({ stats }: { stats: ShardAggregateStats }) {
	return (
		<Card padding="none" className="grid grid-cols-2 gap-0 lg:grid-cols-4">
			<StatCard
				className={CELL_CLASS}
				label="연결된 샤드"
				value={`${stats.allocatedShards} / ${stats.shardCount}`}
				sub={`${stats.processCount}개 프로세스 운영 중`}
			/>
			<StatCard className={CELL_CLASS} label="함께하는 서버" value={stats.totalGuilds} />
			<StatCard className={CELL_CLASS} label="재생 중인 노래" value={stats.totalPlayers} />
			<StatCard className={CELL_CLASS} label="사용 중인 메모리" value={`${stats.totalMemoryMB} MB`} />
		</Card>
	);
}
