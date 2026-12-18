import { formatUptime } from "@sirubot/utils/time";

import { NumberRoll } from "@/components/motion/primitives";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatMemory, formatRelativeTime } from "@/lib/format";
import type { PublicShardProcessInfo, ShardProcessInfo } from "@/lib/shard-api";

function ProcessStatusBadge({ status }: { status: string }) {
	const normalized = status.toLowerCase();
	const config: Record<string, { variant: "success" | "warning" | "info" | "destructive" | "default"; label: string }> = {
		ready: { variant: "success", label: "정상" },
		idle: { variant: "warning", label: "대기" },
		connecting: { variant: "info", label: "연결 중" },
		disconnected: { variant: "destructive", label: "연결 끊김" },
		errored: { variant: "destructive", label: "오류" },
	};
	const { variant, label } = config[normalized] ?? { variant: "default", label: status };
	return <Badge variant={variant}>{label}</Badge>;
}

export function ProcessCard({ process, index }: { process: ShardProcessInfo | PublicShardProcessInfo; index: number }) {
	const memoryLabel = "memoryMB" in process ? `${process.memoryMB}MB` : formatMemory(process.memoryUsage);
	const wsId = "wsId" in process ? process.wsId : undefined;
	const stats = [
		{ label: "함께하는 서버", value: <NumberRoll value={process.guilds} /> },
		{ label: "재생 중인 노래", value: <NumberRoll value={process.players} /> },
		{ label: "메모리", value: memoryLabel },
		{ label: "운영 시간", value: formatUptime(process.uptime) },
	];

	return (
		<Card>
			<div className="flex items-center justify-between gap-4">
				<div>
					<h3 className="text-lg font-semibold text-foreground">프로세스 #{index + 1}</h3>
					{wsId ? <p className="text-xs font-mono text-muted-foreground uppercase">{wsId.slice(0, 12)}</p> : null}
				</div>
				<ProcessStatusBadge status={process.status} />
			</div>

			<div className="flex flex-wrap gap-2">
				{process.shardIds.map((id) => (
					<span key={id} className="inline-flex items-center rounded-control bg-surface-2 px-3 py-1 text-sm font-medium text-muted-foreground">
						샤드 {id}
					</span>
				))}
			</div>

			<dl className="grid grid-cols-2 gap-4 border-t border-border-subtle pt-5 sm:grid-cols-4">
				{stats.map((item) => (
					<div key={item.label} className="min-w-0">
						<dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
						<dd className="truncate text-xl font-bold tabular-nums text-foreground">{item.value}</dd>
					</div>
				))}
			</dl>

			<p className="border-t border-border-subtle pt-4 text-xs text-muted-foreground">
				최근 업데이트: {formatRelativeTime(process.lastHeartbeat)}
			</p>
		</Card>
	);
}
