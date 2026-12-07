"use client";

import Link from "next/link";
import { BOT_MODULES, type BotModule, isModuleDisabled, sanitizeDisabledModules } from "@sirubot/utils/modules";
import { ArrowRight, ExternalLink, Hash, LayoutDashboard, Play, Ticket } from "lucide-react";

import { SectionLabel } from "@/components/primitives/section-label";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useGuildSettings } from "@/hooks/use-guild-settings";
import { cn } from "@/lib/utils";
import type { GuildSettings } from "@/types/settings";

import { InstantSwitch, useInstantToggle } from "./instant-switch";
import { ModuleIcon } from "./module-icon";
import { toggleModuleDisabled } from "./module-toggle";
import type { ServerTabKey } from "./server-tabs";
import { PanelError, PanelHeader, PanelLoading } from "./settings-shared";

const quickRowClass =
	"group -mx-3 flex min-h-14 w-[calc(100%+1.5rem)] items-center gap-3.5 rounded-row px-3 py-3 text-left transition-colors duration-fast hover:bg-surface-2/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

interface ModuleRowProps {
	module: BotModule;
	disabledModules: readonly string[];
	locked: boolean;
	save: (patch: Partial<GuildSettings>) => Promise<GuildSettings>;
	syncCache: (fields: Partial<GuildSettings>) => void;
}

function ModuleRow({ module, disabledModules, locked, save, syncCache }: ModuleRowProps) {
	const enabled = !isModuleDisabled(disabledModules, module.id);
	const titleId = `overview-module-${module.id}-title`;
	const binding = useInstantToggle({
		key: `module-${module.id}`,
		label: `${module.label} 모듈`,
		checked: enabled,
		onCopy: `${module.label} 모듈을 켰어요.`,
		offCopy: `${module.label} 모듈을 껐어요.`,
		locked: locked || !module.toggleable,
		onOptimistic: (next) => syncCache({ disabledModules: toggleModuleDisabled(disabledModules, module.id, next) }),
		write: (next) => save({ disabledModules: toggleModuleDisabled(disabledModules, module.id, next) }),
		onRollback: (previous) => syncCache({ disabledModules: toggleModuleDisabled(disabledModules, module.id, previous) }),
	});

	return (
		<li className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
			<div className={cn("min-w-0 space-y-0.5 transition-opacity duration-fast", !enabled && "opacity-60")}>
				<div className="flex flex-wrap items-center gap-1.5">
					<p id={titleId} className="text-sm font-semibold text-foreground">
						<ModuleIcon id={module.id} className="mr-1.5" />
						{module.label}
					</p>
					{!module.toggleable && (
						<Badge variant="secondary" size="sm">
							항상 켜짐
						</Badge>
					)}
				</div>
				<p className="text-xs text-muted-foreground">{module.description}</p>
			</div>
			<div className="shrink-0">
				<InstantSwitch binding={binding} aria-label={`${module.label} 모듈`} />
			</div>
		</li>
	);
}

interface ServerOverviewTabProps {
	guildId: string;
	onSelectTab: (tab: ServerTabKey) => void;
}

export function ServerOverviewTab({ guildId, onSelectTab }: ServerOverviewTabProps) {
	const { settings, isLoading, error, saving, save, syncCache, reload } = useGuildSettings(guildId);

	if (isLoading || (!settings && !error)) return <PanelLoading label="서버 개요 불러오는 중..." />;
	if (error) return <PanelError error={error} onRetry={reload} />;
	if (!settings) return <PanelLoading label="서버 개요 불러오는 중..." />;

	const disabledModules = sanitizeDisabledModules(settings.disabledModules);
	const enabledCount = BOT_MODULES.length - disabledModules.length;

	return (
		<div className="space-y-6">
			<Card padding="lg" className="gap-6">
				<PanelHeader
					icon={<LayoutDashboard className="h-5 w-5" />}
					title="서버 개요"
					description="모듈 상태와 자주 쓰는 설정이에요."
					action={
						<Badge variant="primary" size="md" className="tabular-nums">
							켜진 모듈 {enabledCount} / {BOT_MODULES.length}
						</Badge>
					}
				/>

				<section aria-label="빠른 작업" className="space-y-1">
					<SectionLabel className="px-0">빠른 작업</SectionLabel>
					<ul className="divide-y divide-border-subtle">
						<li>
							<button type="button" onClick={() => onSelectTab("channels")} className={quickRowClass}>
								<Hash size={18} aria-hidden className="shrink-0 text-primary-text" />
								<span className="min-w-0 flex-1">
									<span className="block text-sm font-semibold text-foreground">기본 채널 설정</span>
									<span className="block text-xs text-muted-foreground">명령어 채널, 고정 패널, 입력 재생 설정</span>
								</span>
								<ArrowRight size={16} aria-hidden className="shrink-0 text-muted-foreground transition-transform duration-fast group-hover:translate-x-0.5" />
							</button>
						</li>
						<li>
							<Link href={`/player/${guildId}`} className={quickRowClass}>
								<Play size={18} aria-hidden className="shrink-0 text-primary-text" />
								<span className="min-w-0 flex-1">
									<span className="block text-sm font-semibold text-foreground">플레이어 열기</span>
									<span className="block text-xs text-muted-foreground">웹에서 재생과 대기열을 바로 조작</span>
								</span>
								<ExternalLink size={16} aria-hidden className="shrink-0 text-muted-foreground" />
							</Link>
						</li>
						<li>
							<button type="button" onClick={() => onSelectTab("ticket")} className={quickRowClass}>
								<Ticket size={18} aria-hidden className="shrink-0 text-primary-text" />
								<span className="min-w-0 flex-1">
									<span className="block text-sm font-semibold text-foreground">티켓 패널 게시</span>
									<span className="block text-xs text-muted-foreground">문의 패널을 채널에 올리고 관리</span>
								</span>
								<ArrowRight size={16} aria-hidden className="shrink-0 text-muted-foreground transition-transform duration-fast group-hover:translate-x-0.5" />
							</button>
						</li>
					</ul>
				</section>
			</Card>

			<Card padding="lg" className="gap-5">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="space-y-0.5">
						<h2 className="text-base font-bold text-foreground">모듈 상태</h2>
						<p className="text-xs text-muted-foreground">이 서버에서 쓸 기능을 켜고 꺼요.</p>
					</div>
				</div>

				<ul className="divide-y divide-border-subtle">
					{BOT_MODULES.map((module) => (
						<ModuleRow key={module.id} module={module} disabledModules={disabledModules} locked={saving} save={save} syncCache={syncCache} />
					))}
				</ul>
			</Card>
		</div>
	);
}
