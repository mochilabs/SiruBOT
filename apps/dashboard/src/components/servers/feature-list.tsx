"use client";

import { type ReactNode, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type BotModuleId, isModuleDisabled } from "@sirubot/utils/modules";
import { ChevronRight, ExternalLink, LayoutGrid } from "lucide-react";
import { useSWRConfig } from "swr";

import { SectionLabel } from "@/components/primitives/section-label";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useServerSummary } from "@/hooks/use-server-summary";
import { ApiError } from "@/lib/api-error";
import type { ServerSummary } from "@/lib/server-summary-schema";
import { cn } from "@/lib/utils";

import {
	FEATURE_GROUPS,
	type FeatureDef,
	type FeatureGroupDef,
	FeatureIcon,
	type FeatureToggleContext,
	type FeatureToggleDef,
	writeModuleToggle,
} from "./feature-registry";
import { featureStatusLine, type FeatureStatusLookups, type StatusLine } from "./feature-status";
import { InstantSwitch, type InstantToggleBinding, useInstantToggle } from "./instant-switch";
import { toggleModuleDisabled } from "./module-toggle";
import type { ServerTabKey } from "./server-tabs";
import { PanelError, PanelHeader } from "./settings-shared";

const FLAT_CARD_CLASS =
	"gap-6 overflow-visible max-sm:overflow-visible max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none";

function statusToneClass(tone: StatusLine["tone"]): string {
	if (tone === "warning") return "font-medium text-warning";
	if (tone === "muted") return "text-muted-foreground/70";
	return "text-muted-foreground";
}

export interface FeatureRowProps {
	feature: FeatureDef;
	guildId?: string;
	status: StatusLine;
	toggle?: InstantToggleBinding;
	onOpen?: () => void;
}

export function FeatureRow({ feature, guildId, status, toggle, onOpen }: FeatureRowProps) {
	const href = feature.href && guildId ? feature.href(guildId) : null;
	const triggerClass =
		"flex min-w-0 flex-1 items-center gap-3 text-left pointer-coarse:min-h-11 after:absolute after:inset-0 after:rounded-row focus-visible:outline-hidden focus-visible:after:ring-2 focus-visible:after:ring-ring";

	const content = (
		<>
			<FeatureIcon
				feature={feature}
				size={18}
				className="shrink-0 text-muted-foreground transition-colors duration-fast group-hover/row:text-foreground"
			/>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
				<span className="truncate text-base font-semibold text-foreground sm:w-36 sm:shrink-0">
					{feature.label}
				</span>
				<span className={cn("truncate text-xs", statusToneClass(status.tone))}>{status.text}</span>
			</span>
		</>
	);

	return (
		<li className="group/row relative flex items-center gap-2 rounded-row px-3 py-2.5 transition-colors duration-fast hover:bg-surface-2">
			{href ? (
				<Link href={href} className={triggerClass}>
					{content}
				</Link>
			) : (
				<button type="button" onClick={onOpen} className={triggerClass}>
					{content}
				</button>
			)}
			{toggle && (
				<div className="relative z-10 flex shrink-0 items-center justify-center pointer-coarse:min-h-11 pointer-coarse:min-w-11">
					<InstantSwitch binding={toggle} aria-label={`${feature.label} 켜기`} />
				</div>
			)}
			{href ? (
				<ExternalLink size={16} aria-hidden className="pointer-events-none shrink-0 text-muted-foreground/70" />
			) : (
				<ChevronRight size={16} aria-hidden className="pointer-events-none shrink-0 text-muted-foreground/70" />
			)}
		</li>
	);
}

export interface FeatureGroupProps {
	module?: BotModuleId;
	label: string;
	enabled?: boolean;
	toggle?: InstantToggleBinding;
	emptyDescription?: string;
	children?: ReactNode;
}

export function FeatureGroup({
	label,
	enabled = true,
	toggle,
	emptyDescription,
	children,
}: FeatureGroupProps) {
	return (
		<section
			aria-label={label}
			className="flex flex-col gap-1.5 border-t border-border-subtle pt-5 first:border-t-0 first:pt-0"
		>
			<div className="flex items-center justify-between gap-3 px-3">
				<SectionLabel as="div" className="px-0 py-0 text-sm font-semibold text-foreground">
					{label}
				</SectionLabel>
				{toggle && (
					<div className="flex shrink-0 items-center gap-2">
						{!enabled && <span className="text-xs font-medium text-muted-foreground/70">꺼짐</span>}
						<div className="flex items-center justify-center pointer-coarse:-my-2.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11">
							<InstantSwitch binding={toggle} aria-label={`${label} 모듈`} />
						</div>
					</div>
				)}
			</div>
			{children ? (
				<ul className={cn("space-y-0.5 transition-opacity duration-fast", !enabled && "opacity-60")}>{children}</ul>
			) : (
				emptyDescription && (
					<p className={cn("px-3 py-2 text-xs text-muted-foreground/70 transition-opacity duration-fast", !enabled && "opacity-60")}>
						{emptyDescription}
					</p>
				)
			)}
		</section>
	);
}

interface ToggleableFeatureRowProps {
	guildId: string;
	feature: FeatureDef;
	toggleDef: FeatureToggleDef;
	summary: ServerSummary;
	status: StatusLine;
	patchSummary: (updater: (prev: ServerSummary) => ServerSummary) => void;
	reloadSummary: () => void;
	onSelect: (key: ServerTabKey, options?: { enable?: boolean }) => void;
	onAuthError: (error: unknown) => void;
}

function ToggleableFeatureRow({
	guildId,
	feature,
	toggleDef,
	summary,
	status,
	patchSummary,
	reloadSummary,
	onSelect,
	onAuthError,
}: ToggleableFeatureRowProps) {
	const { mutate: globalMutate } = useSWRConfig();
	const previousSummaryRef = useRef<ServerSummary | null>(null);
	const undoSummaryRef = useRef<ServerSummary | null>(null);
	const pendingContextRef = useRef<FeatureToggleContext | null>(null);

	const rawChecked = toggleDef.read(summary);
	const unavailable = rawChecked === null;
	const checked = rawChecked ?? false;

	const binding = useInstantToggle<void>({
		key: `list:${feature.key}`,
		label: feature.label,
		checked,
		locked: unavailable,
		onCopy: toggleDef.onCopy,
		offCopy: toggleDef.offCopy,
		missing: toggleDef.missing ? () => toggleDef.missing!(summary) : undefined,
		onMissing: () => {
			if (!feature.href) onSelect(feature.key as ServerTabKey, { enable: true });
		},
		onOptimistic: (next, undo) => {
			previousSummaryRef.current = summary;
			const undoPrev = undo ? undoSummaryRef.current : null;
			pendingContextRef.current = { summary, previousSummary: undoPrev, undo };
			patchSummary((prev) => toggleDef.patchSummary(prev, next, undoPrev, undo));
		},
		write: (next) => {
			const context = pendingContextRef.current ?? { summary, previousSummary: null, undo: false };
			return toggleDef.write(guildId, next, context);
		},
		onCommitted: () => {
			const context = pendingContextRef.current;
			if (context && !context.undo) undoSummaryRef.current = context.summary;
			reloadSummary();
			if (toggleDef.swrPath) void globalMutate(`/api/servers/${guildId}${toggleDef.swrPath}`);
		},
		onRollback: () => {
			const snapshot = previousSummaryRef.current;
			if (snapshot) patchSummary(() => snapshot);
			else reloadSummary();
		},
		onError: onAuthError,
	});

	return (
		<FeatureRow
			feature={feature}
			guildId={guildId}
			status={status}
			toggle={binding}
			onOpen={() => {
				if (!feature.href) onSelect(feature.key as ServerTabKey);
			}}
		/>
	);
}

interface ModuleFeatureGroupProps {
	guildId: string;
	group: FeatureGroupDef;
	moduleId: BotModuleId;
	summary: ServerSummary;
	lookups: FeatureStatusLookups;
	patchSummary: (updater: (prev: ServerSummary) => ServerSummary) => void;
	reloadSummary: () => void;
	onSelect: (key: ServerTabKey, options?: { enable?: boolean }) => void;
	onAuthError: (error: unknown) => void;
}

function ModuleFeatureGroup({
	guildId,
	group,
	moduleId,
	summary,
	lookups,
	patchSummary,
	reloadSummary,
	onSelect,
	onAuthError,
}: ModuleFeatureGroupProps) {
	const { mutate: globalMutate } = useSWRConfig();
	const previousDisabledRef = useRef<readonly string[]>(summary.disabledModules);
	const baseDisabledRef = useRef<readonly string[]>(summary.disabledModules);

	const enabled = !isModuleDisabled(summary.disabledModules, moduleId);

	const binding = useInstantToggle<void>({
		key: `module:${moduleId}`,
		label: `${group.label} 모듈`,
		checked: enabled,
		onCopy: `${group.label} 모듈을 켰어요.`,
		offCopy: `${group.label} 모듈을 껐어요.`,
		onOptimistic: (next) => {
			previousDisabledRef.current = summary.disabledModules;
			baseDisabledRef.current = summary.disabledModules;
			const nextDisabled = toggleModuleDisabled(summary.disabledModules, moduleId, next);
			patchSummary((prev) => ({ ...prev, disabledModules: nextDisabled }));
		},
		write: (next) => writeModuleToggle(guildId, baseDisabledRef.current, moduleId, next),
		onCommitted: () => {
			reloadSummary();
			void globalMutate(`/api/servers/${guildId}/settings`);
		},
		onRollback: () => {
			const prevDisabled = previousDisabledRef.current;
			patchSummary((prev) => ({ ...prev, disabledModules: [...prevDisabled] }));
		},
		onError: onAuthError,
	});

	return (
		<FeatureGroup
			module={moduleId}
			label={group.label}
			enabled={enabled}
			toggle={binding}
			emptyDescription={group.emptyDescription}
		>
			{group.features.length > 0 &&
				group.features.map((feature) => {
					const status = featureStatusLine(feature.key, summary, lookups);
					if (feature.toggle) {
						return (
							<ToggleableFeatureRow
								key={feature.key}
								guildId={guildId}
								feature={feature}
								toggleDef={feature.toggle}
								summary={summary}
								status={status}
								patchSummary={patchSummary}
								reloadSummary={reloadSummary}
								onSelect={onSelect}
								onAuthError={onAuthError}
							/>
						);
					}
					return (
						<FeatureRow
							key={feature.key}
							feature={feature}
							guildId={guildId}
							status={status}
							onOpen={() => {
								if (!feature.href) onSelect(feature.key as ServerTabKey);
							}}
						/>
					);
				})}
		</FeatureGroup>
	);
}

function FeatureListSkeleton() {
	return (
		<Card padding="lg" className={FLAT_CARD_CLASS} role="status" aria-label="기능 목록 불러오는 중...">
			<div className="space-y-1.5">
				<Skeleton.Line width="6rem" height="h-6" />
				<Skeleton.Line width="14rem" height="h-4" />
			</div>
			<div className="flex flex-col gap-5">
				{[4, 3, 5].map((rows, groupIdx) => (
					<div
						key={groupIdx}
						className="flex flex-col gap-2 border-t border-border-subtle pt-5 first:border-t-0 first:pt-0"
					>
						<div className="flex items-center justify-between px-3">
							<Skeleton.Line width="3.5rem" height="h-3.5" />
							{groupIdx > 0 && <Skeleton className="h-6 w-11 rounded-full" />}
						</div>
						<div className="space-y-1">
							{Array.from({ length: rows }).map((_, rowIdx) => (
								<div key={rowIdx} className="flex items-center gap-3 px-3 py-2.5">
									<Skeleton className="size-4 shrink-0 rounded-control" />
									<div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
										<Skeleton.Line width="6rem" height="h-4" />
										<Skeleton.Line width="10rem" height="h-3.5" />
									</div>
								</div>
							))}
						</div>
					</div>
				))}
			</div>
		</Card>
	);
}

export interface FeatureListProps {
	guildId: string;
	onSelect: (key: ServerTabKey, options?: { enable?: boolean }) => void;
}

export function FeatureList({ guildId, onSelect }: FeatureListProps) {
	const router = useRouter();
	const { data: summary, error, isLoading, patch, reload } = useServerSummary(guildId);
	const { channels } = useGuildChannels(guildId, true);

	if (isLoading || (!summary && !error)) return <FeatureListSkeleton />;
	if (error || !summary) return <PanelError error={error ?? new ApiError("상태를 불러오지 못했어요.", true)} onRetry={reload} />;

	const lookups: FeatureStatusLookups = { channels };

	const handleAuthError = (err: unknown) => {
		if (err instanceof ApiError && err.status === 401) {
			router.push(`/api/auth/signin?callbackUrl=${encodeURIComponent(`/servers/${guildId}`)}`);
		}
	};

	return (
		<Card padding="lg" className={FLAT_CARD_CLASS}>
			<PanelHeader
				icon={<LayoutGrid className="h-5 w-5" />}
				title="기능 목록"
				description="서버에서 쓸 기능을 켜고 설정해요."
			/>
			<div className="flex flex-col gap-5">
				{FEATURE_GROUPS.map((group) =>
					group.module ? (
						<ModuleFeatureGroup
							key={group.id}
							guildId={guildId}
							group={group}
							moduleId={group.module}
							summary={summary}
							lookups={lookups}
							patchSummary={patch}
							reloadSummary={reload}
							onSelect={onSelect}
							onAuthError={handleAuthError}
						/>
					) : (
						<FeatureGroup key={group.id} label={group.label}>
							{group.features.map((feature) => (
								<FeatureRow
									key={feature.key}
									feature={feature}
									guildId={guildId}
									status={featureStatusLine(feature.key, summary, lookups)}
									onOpen={() => {
										if (!feature.href) onSelect(feature.key as ServerTabKey);
									}}
								/>
							))}
						</FeatureGroup>
					),
				)}
			</div>
		</Card>
	);
}
