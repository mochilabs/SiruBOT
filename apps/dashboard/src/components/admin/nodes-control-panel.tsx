"use client";

import { useState } from "react";
import type { BotAdminEmojiItem, BotAdminNodeItem, BotAdminReloadStore } from "@sirubot/utils/botAdmin";
import { formatUptime } from "@sirubot/utils/time";
import { PlugZap, PowerOff, RadioTower, RotateCcw, Smile } from "lucide-react";
import useSWR from "swr";

import { RefreshSpinIcon } from "@/components/motion/ui-icons";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { EmptyState } from "@/components/primitives/empty-state";
import { StatusDot } from "@/components/primitives/status-dot";
import { InfoBox, PanelHeader, RetryLink, WarningBox } from "@/components/servers/settings-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonCard } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { formatMemory } from "@/lib/format";
import { notifyApiError } from "@/lib/notify";
import { createApiFetcher } from "@/lib/swr";

const botNodesFetcher = createApiFetcher<{ nodes: BotAdminNodeItem[] }>("노드 상태를 불러오지 못했어요.");

export function NodesAndControlPanel() {
	const { data, error, isLoading, isValidating, mutate } = useSWR<{ nodes: BotAdminNodeItem[] }>(
		"/api/admin/bot-control",
		botNodesFetcher,
		{ refreshInterval: 10_000 },
	);
	const [busyKey, setBusyKey] = useState<string | null>(null);
	const [disconnectTarget, setDisconnectTarget] = useState<string | null>(null);
	const [emojis, setEmojis] = useState<BotAdminEmojiItem[] | null>(null);
	const [reloadStores, setReloadStores] = useState<BotAdminReloadStore[] | null>(null);

	async function runBotAction(
		actionKey: string,
		payload: {
			kind: "node-reconnect" | "node-disconnect" | "emojis-list" | "emojis-sync" | "reload-stores";
			nodeId?: string;
		},
		fallbackError: string,
	) {
		setBusyKey(actionKey);
		try {
			const res = await fetch("/api/admin/bot-control", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});
			const body = await res.json().catch(() => ({}));
			if (!res.ok) {
				toast.error(body?.error ?? fallbackError);
				return;
			}
			if (body.nodes) {
				await mutate({ nodes: body.nodes }, { revalidate: false });
			} else {
				void mutate();
			}
			if (body.emojis) {
				setEmojis(body.emojis);
			}
			if (body.stores) {
				setReloadStores(body.stores);
			}
			if (body.message) {
				toast.success(body.message);
			}
		} catch (err) {
			notifyApiError(err, fallbackError);
		} finally {
			setBusyKey(null);
		}
	}

	const nodes = data?.nodes ?? [];

	return (
		<div className="space-y-6">
			<Card padding="md" className="space-y-5">
				<PanelHeader
					icon={<RadioTower size={20} />}
					title="봇 Lavalink 노드 연결 제어"
					description="봇 프로세스에 연결된 Lavalink 노드의 세션, 핑, 부하를 확인하고 재연결하거나 연결을 해제해요."
					action={
						<Button variant="secondary" size="sm" icon={<RefreshSpinIcon spinning={isValidating} size={14} />} onClick={() => void mutate()}>
							상태 새로고침
						</Button>
					}
				/>

				{isLoading && !data ? (
					<div className="grid gap-4 md:grid-cols-2">
						<SkeletonCard className="h-44" />
						<SkeletonCard className="h-44" />
					</div>
				) : error && !data ? (
					<WarningBox>
						봇 노드 상태를 조회하지 못했어요. ({error.message}) <RetryLink onRetry={() => void mutate()} />
					</WarningBox>
				) : nodes.length === 0 ? (
					<EmptyState
						icon={RadioTower}
						size="sm"
						title="등록된 Lavalink 노드가 없어요."
						description="봇이 아직 오디오 노드를 초기화하지 않았거나 응답하지 않았어요."
					/>
				) : (
					<ul className="divide-y divide-border-subtle">
						{nodes.map((node) => {
							const reconnectKey = `reconnect:${node.id}`;
							const disconnectKey = `disconnect:${node.id}`;
							const cpuPercent = (node.cpuLavalinkLoad * 100).toFixed(1);
							const sysPercent = (node.cpuSystemLoad * 100).toFixed(1);

							return (
								<li key={node.id} className="space-y-4 py-4 first:pt-0 last:pb-0">
									<div className="flex items-start justify-between gap-3">
										<div className="min-w-0 space-y-1">
											<div className="flex items-center gap-2">
												<StatusDot status={node.connected ? "ready" : "disconnected"} />
												<span className="font-bold text-foreground">{node.id}</span>
												<Badge variant={node.connected ? "success" : "danger"} size="sm">
													{node.connected ? "연결됨" : "연결 끊김"}
												</Badge>
											</div>
											<p className="font-mono text-xs text-muted-foreground/70">
												{node.host}:{node.port}
											</p>
										</div>

										<div className="flex shrink-0 items-center gap-2">
											<Button
												variant="ghost"
												size="sm"
												loading={busyKey === reconnectKey}
												disabled={busyKey !== null}
												icon={<PlugZap size={14} />}
												onClick={() =>
													void runBotAction(
														reconnectKey,
														{ kind: "node-reconnect", nodeId: node.id },
														"노드 재연결 요청에 실패했어요.",
													)
												}
											>
												재연결
											</Button>
											{node.connected && (
												<Button
													variant="danger"
													size="sm"
													loading={busyKey === disconnectKey}
													disabled={busyKey !== null}
													icon={<PowerOff size={14} />}
													onClick={() => setDisconnectTarget(node.id)}
												>
													해제
												</Button>
											)}
										</div>
									</div>

									<dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
									{[
										{ label: "재생 중 플레이어", value: `${node.playingPlayers} / ${node.players}` },
										{ label: "Lavalink CPU", value: `${cpuPercent}%` },
										{ label: "시스템 CPU", value: `${sysPercent}%` },
										{ label: "메모리", value: formatMemory(node.memoryUsedBytes) },
										{ label: "핑", value: node.pingMs != null ? `${node.pingMs}ms` : "-" },
										{ label: "가동 시간", value: formatUptime(node.uptimeMs) },
									].map((metric) => (
										<div key={metric.label} className="min-w-0">
											<dt className="text-xs text-muted-foreground">{metric.label}</dt>
											<dd className="truncate text-base font-bold tabular-nums text-foreground">{metric.value}</dd>
										</div>
									))}
								</dl>

								{node.sessionId && (
										<p className="truncate font-mono text-2xs text-muted-foreground/70">세션 {node.sessionId}</p>
									)}
								</li>
							);
						})}
					</ul>
				)}
			</Card>

			<Card padding="md" className="gap-0">
				<section className="space-y-4">
					<PanelHeader
						icon={<Smile size={20} />}
						title="앱 이모지"
						description="애플리케이션에 등록된 이모지를 조회하거나 로컬 리소스와 동기화해요."
						action={
							<div className="flex items-center gap-2">
								<Button
									variant="secondary"
									size="sm"
									loading={busyKey === "emojis-list"}
									disabled={busyKey !== null}
									onClick={() =>
										void runBotAction("emojis-list", { kind: "emojis-list" }, "앱 이모지 조회에 실패했어요.")
									}
								>
									목록 조회
								</Button>
								<Button
									variant="secondary"
									size="sm"
									loading={busyKey === "emojis-sync"}
									disabled={busyKey !== null}
									icon={<RefreshSpinIcon spinning={busyKey === "emojis-sync"} size={14} />}
									onClick={() =>
										void runBotAction("emojis-sync", { kind: "emojis-sync" }, "앱 이모지 동기화에 실패했어요.")
									}
								>
									동기화 실행
								</Button>
							</div>
						}
					/>

					{emojis ? (
						<div className="space-y-2">
							<p className="text-xs font-medium text-muted-foreground">
								등록된 이모지 <span className="font-bold text-foreground tabular-nums">{emojis.length}</span>개
							</p>
							<div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto">
								{emojis.map((item) => (
									<Badge key={item.id} variant="secondary" size="sm" className="font-mono">
										:{item.name}: ({item.id})
									</Badge>
								))}
							</div>
						</div>
					) : (
						<InfoBox>목록 조회를 누르면 이모지 이름과 ID를 보여줘요.</InfoBox>
					)}
				</section>

				<section className="mt-6 space-y-4 border-t border-border-subtle pt-6">
					<PanelHeader
						icon={<RotateCcw size={20} />}
						title="Sapphire 스토어 리로드"
						description="모든 봇 프로세스의 명령어, 리스너, 인터랙션 핸들러를 재시작 없이 다시 불러와요."
						action={
							<Button
								variant="secondary"
								size="sm"
								loading={busyKey === "reload-stores"}
								disabled={busyKey !== null}
								icon={<RotateCcw size={14} />}
								onClick={() =>
									void runBotAction("reload-stores", { kind: "reload-stores" }, "스토어 리로드에 실패했어요.")
								}
							>
								전체 스토어 리로드
							</Button>
						}
					/>

					{reloadStores ? (
						<div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
							{reloadStores.map((st) => (
								<div key={st.storeName} className="text-xs">
									<p className="font-bold text-foreground">{st.storeName}</p>
									<p className="mt-0.5 text-muted-foreground tabular-nums">
										성공 {st.succeeded}/{st.total}
										{st.failed > 0 ? `, 실패 ${st.failed}` : ""}
									</p>
								</div>
							))}
						</div>
					) : (
						<InfoBox>봇의 /리로드 개발 명령어와 같은 동작이에요.</InfoBox>
					)}
				</section>
			</Card>

			<ConfirmDialog
				open={disconnectTarget !== null}
				title="Lavalink 노드 연결 해제"
				confirmLabel="연결 해제"
				loading={disconnectTarget !== null && busyKey === `disconnect:${disconnectTarget}`}
				onClose={() => setDisconnectTarget(null)}
				onConfirm={() => {
					const target = disconnectTarget;
					if (!target) return;
					void runBotAction(
						`disconnect:${target}`,
						{ kind: "node-disconnect", nodeId: target },
						"노드 연결 해제에 실패했어요.",
					).finally(() => setDisconnectTarget(null));
				}}
			>
				{disconnectTarget ? (
					<>
						노드 <strong>{disconnectTarget}</strong>의 연결을 해제할까요? 이 노드를 사용 중인 서버의 음악 재생이 즉시 중단돼요.
					</>
				) : null}
			</ConfirmDialog>
		</div>
	);
}
