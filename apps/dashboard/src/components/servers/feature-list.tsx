"use client";

import { Fragment, type ReactNode, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type BotModuleId, isModuleDisabled } from "@sirubot/utils/modules";
import { ONBOARDING_INTENTS, type OnboardingIntentId } from "@sirubot/utils/onboarding";
import { ChevronRight, ExternalLink, Search } from "lucide-react";
import { useSWRConfig } from "swr";

import { EmptyState } from "@/components/primitives/empty-state";
import { SectionLabel } from "@/components/primitives/section-label";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { useDragScroll } from "@/hooks/use-drag-scroll";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useServerOnboarding } from "@/hooks/use-server-onboarding";
import { useServerSummary } from "@/hooks/use-server-summary";
import { ApiError } from "@/lib/api-error";
import { loginPath } from "@/lib/login-path";
import type { ServerSummary } from "@/lib/server-summary-schema";
import { cn } from "@/lib/utils";

import { FEATURE_GROUPS, type FeatureDef, type FeatureGroupDef, FeatureIcon, writeModuleToggle } from "./feature-registry";
import { featureStatusLine, type FeatureStatusLookups, type StatusLine } from "./feature-status";
import { getFeatureSwitch, type UndoWrite } from "./feature-switch";
import { InstantSwitch, type InstantToggleBinding, useInstantToggle } from "./instant-switch";
import { toggleModuleDisabled } from "./module-toggle";
import { OnboardingChecklist } from "./onboarding-checklist";
import type { ServerTabKey } from "./server-tabs";
import { FeaturePageFrame, PanelError, PanelHeader } from "./settings-shared";

function statusToneClass(tone: StatusLine["tone"]): string {
	if (tone === "warning") return "font-medium text-warning";
	if (tone === "muted") return "text-muted-foreground";
	return "text-muted-foreground";
}

export interface FeatureRowProps {
	feature: FeatureDef;
	guildId?: string;
	status: StatusLine;
	onOpen?: () => void;
	action?: ReactNode;
}

export function FeatureRow({ feature, guildId, status, onOpen, action }: FeatureRowProps) {
	const href = feature.href && guildId ? feature.href(guildId) : null;
	const triggerClass =
		"flex min-w-0 flex-1 items-center gap-3 text-left pointer-coarse:min-h-11 after:absolute after:inset-0 after:rounded-row focus-visible:outline-hidden focus-visible:after:ring-2 focus-visible:after:ring-ring";

	const content = (
		<>
			<span
				aria-hidden
				className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-3 text-primary-text"
			>
				<FeatureIcon feature={feature} size={20} />
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="truncate text-sm font-semibold text-foreground sm:text-base">{feature.label}</span>
				<span className="line-clamp-2 text-xs text-muted-foreground sm:text-sm">{feature.description}</span>
				<span className={cn("truncate text-xs", statusToneClass(status.tone))}>{status.text}</span>
			</span>
		</>
	);

	return (
		<li className="group/row relative flex items-center gap-3 rounded-row px-3 py-3 transition-colors duration-fast hover:bg-surface-2">
			{href ? (
				<Link href={href} className={triggerClass}>
					{content}
				</Link>
			) : (
				<button type="button" onClick={onOpen} className={triggerClass}>
					{content}
				</button>
			)}
			{action && <div className="relative z-10 shrink-0">{action}</div>}
			{href ? (
				<ExternalLink size={16} aria-hidden className="pointer-events-none shrink-0 text-muted-foreground" />
			) : (
				!action && <ChevronRight size={16} aria-hidden className="pointer-events-none shrink-0 text-muted-foreground" />
			)}
		</li>
	);
}

export interface FeatureSwitchButtonProps {
	guildId: string;
	feature: FeatureDef;
	summary: ServerSummary;
	moduleOff: boolean;
	patchSummary: (updater: (prev: ServerSummary) => ServerSummary) => void;
	reloadSummary: () => void;
	onOpen: () => void;
	onAuthError: (error: unknown) => void;
	locked?: boolean;
}

export function FeatureSwitchButton({ guildId, feature, summary, moduleOff, locked, patchSummary, reloadSummary, onOpen, onAuthError }: FeatureSwitchButtonProps) {
	const { mutate: globalMutate } = useSWRConfig();
	const definition = getFeatureSwitch(feature.key);
	const previousRef = useRef(summary.features);
	const undoWriteRef = useRef<UndoWrite | null>(null);
	const undoingRef = useRef(false);
	const on = definition?.isOn(summary.features) ?? false;
	const direct = definition?.direct;

	const binding = useInstantToggle<void>({
		key: `feature:${feature.key}`,
		label: feature.label,
		checked: on,
		locked,
		onCopy: `${feature.label} 기능을 켰어요.`,
		offCopy: `${feature.label} 기능을 껐어요.`,
		onOptimistic: (next, undo) => {
			undoingRef.current = undo;
			previousRef.current = summary.features;
			if (direct) patchSummary((prev) => ({ ...prev, features: direct.patch(prev.features, next) }));
		},
		write: async (next) => {
			if (undoingRef.current && undoWriteRef.current) return undoWriteRef.current();
			undoWriteRef.current = (await direct?.write(guildId, next)) ?? null;
		},
		onCommitted: () => {
			reloadSummary();
			if (direct) void globalMutate(`/api/servers/${guildId}${direct.path}`);
		},
		onRollback: () => {
			const features = previousRef.current;
			patchSummary((prev) => ({ ...prev, features }));
		},
		onError: onAuthError,
	});

	if (moduleOff) return <span className="text-xs font-medium text-muted-foreground">모듈 꺼짐</span>;

	const switchHere = Boolean(direct?.canWrite(summary.features, !on));
	return <UseButton label={feature.label} binding={binding} onOpen={switchHere ? undefined : onOpen} />;
}

interface UseButtonProps {
	label: string;
	binding: InstantToggleBinding;
	/** Set when the feature cannot be switched from the list, so the button opens its screen instead. */
	onOpen?: () => void;
}

function UseButton({ label, binding, onOpen }: UseButtonProps) {
	const on = binding.checked;
	return (
		<Button
			variant="state-toggle"
			size="sm"
			active={on}
			loading={binding.pending}
			disabled={binding.locked}
			aria-pressed={onOpen ? undefined : on}
			aria-label={onOpen ? `${label} 설정 열기` : `${label} ${on ? "끄기" : "켜기"}`}
			onClick={() => (onOpen ? onOpen() : binding.onToggle(!on))}
			className="min-w-16 pointer-coarse:min-h-11"
		>
			{on ? "사용 중" : "사용"}
		</Button>
	);
}

interface ModuleSwitchProps {
	label: string;
	binding: InstantToggleBinding;
}

function ModuleSwitch({ label, binding }: ModuleSwitchProps) {
	return (
		<div className="flex shrink-0 items-center gap-2.5 text-sm font-medium text-muted-foreground">
			<span aria-hidden>{binding.checked ? "켜짐" : "꺼짐"}</span>
			<div className="flex items-center justify-center pointer-coarse:-my-2.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11">
				<InstantSwitch binding={binding} aria-label={`${label} 모듈`} />
			</div>
		</div>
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
				{toggle && <ModuleSwitch label={label} binding={toggle} />}
			</div>
			{children ? (
				<ul className={cn("space-y-0.5 transition-opacity duration-fast", !enabled && "opacity-60")}>{children}</ul>
			) : (
				emptyDescription && (
					<p className={cn("px-3 py-2 text-xs text-muted-foreground transition-opacity duration-fast", !enabled && "opacity-60")}>
						{emptyDescription}
					</p>
				)
			)}
		</section>
	);
}

interface FeatureListRowProps {
	guildId: string;
	feature: FeatureDef;
	summary: ServerSummary;
	lookups: FeatureStatusLookups;
	moduleOff?: boolean;
	patchSummary: (updater: (prev: ServerSummary) => ServerSummary) => void;
	reloadSummary: () => void;
	onSelect: (key: ServerTabKey) => void;
	onAuthError: (error: unknown) => void;
}

function FeatureListRow({ guildId, feature, summary, lookups, moduleOff = false, patchSummary, reloadSummary, onSelect, onAuthError }: FeatureListRowProps) {
	const open = () => {
		if (!feature.href) onSelect(feature.key as ServerTabKey);
	};
	const hasState = !feature.href && getFeatureSwitch(feature.key)?.isOn(summary.features) != null;
	return (
		<FeatureRow
			feature={feature}
			guildId={guildId}
			status={featureStatusLine(feature.key, summary, lookups)}
			onOpen={open}
			action={
				hasState ? (
					<FeatureSwitchButton
						guildId={guildId}
						feature={feature}
						summary={summary}
						moduleOff={moduleOff}
						patchSummary={patchSummary}
						reloadSummary={reloadSummary}
						onOpen={open}
						onAuthError={onAuthError}
					/>
				) : undefined
			}
		/>
	);
}

interface ModuleToggleProps {
	guildId: string;
	moduleId: BotModuleId;
	label: string;
	summary: ServerSummary;
	patchSummary: (updater: (prev: ServerSummary) => ServerSummary) => void;
	reloadSummary: () => void;
	onAuthError: (error: unknown) => void;
}

function useModuleToggle({ guildId, moduleId, label, summary, patchSummary, reloadSummary, onAuthError }: ModuleToggleProps): InstantToggleBinding {
	const { mutate: globalMutate } = useSWRConfig();
	const previousDisabledRef = useRef<readonly string[]>(summary.disabledModules);
	const baseDisabledRef = useRef<readonly string[]>(summary.disabledModules);

	return useInstantToggle<void>({
		key: `module:${moduleId}`,
		label: `${label} 모듈`,
		checked: !isModuleDisabled(summary.disabledModules, moduleId),
		onCopy: `${label} 모듈을 켰어요.`,
		offCopy: `${label} 모듈을 껐어요.`,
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
}

interface ModuleRowProps extends FeatureListRowProps {
	moduleId: BotModuleId;
}

/** A module with a single feature: one row with the module's on/off button, instead of a group that repeats its name. */
function ModuleRow({ guildId, feature, moduleId, summary, lookups, patchSummary, reloadSummary, onSelect, onAuthError }: ModuleRowProps) {
	const binding = useModuleToggle({ guildId, moduleId, label: feature.label, summary, patchSummary, reloadSummary, onAuthError });
	return (
		<FeatureRow
			feature={feature}
			guildId={guildId}
			status={binding.checked ? featureStatusLine(feature.key, summary, lookups) : { text: "모두 멈춰 있어요", tone: "muted" }}
			onOpen={() => onSelect(feature.key as ServerTabKey)}
			action={<UseButton label={feature.label} binding={binding} />}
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
	onSelect: (key: ServerTabKey) => void;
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
	const enabled = !isModuleDisabled(summary.disabledModules, moduleId);
	const binding = useModuleToggle({ guildId, moduleId, label: group.label, summary, patchSummary, reloadSummary, onAuthError });

	return (
		<FeatureGroup
			module={moduleId}
			label={group.label}
			enabled={enabled}
			toggle={binding}
			emptyDescription={group.emptyDescription}
		>
			{group.features.length > 0 &&
				group.features.map((feature, idx) => (
					<Fragment key={feature.key}>
						{feature.subgroup && feature.subgroup !== group.features[idx - 1]?.subgroup && (
							<li role="presentation" className="px-3 pt-2 pb-0.5 text-xs text-muted-foreground first:pt-0">
								{feature.subgroup}
							</li>
						)}
						<FeatureListRow
							guildId={guildId}
							feature={feature}
							summary={summary}
							lookups={lookups}
							moduleOff={!enabled}
							patchSummary={patchSummary}
							reloadSummary={reloadSummary}
							onSelect={onSelect}
							onAuthError={onAuthError}
						/>
					</Fragment>
				))}
		</FeatureGroup>
	);
}

function FeatureListHeader() {
	return <PanelHeader page title="기능 목록" />;
}

function FeatureListSkeleton() {
	return (
		<div className="flex flex-col gap-5" role="status" aria-label="기능 목록을 불러오고 있어요">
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
									<Skeleton className="size-10 shrink-0 rounded-control" />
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
	);
}

type CategoryFilter = "all" | FeatureGroupDef["id"];

export function orderGroupsByIntents(groups: readonly FeatureGroupDef[], intents: readonly OnboardingIntentId[]): FeatureGroupDef[] {
	const wanted = new Set<BotModuleId>(ONBOARDING_INTENTS.filter((intent) => intents.includes(intent.id)).flatMap((intent) => intent.modules));
	const chosen = groups.filter((group) => group.module && wanted.has(group.module));
	return [...chosen, ...groups.filter((group) => !chosen.includes(group))];
}

function filterFeatureGroups(query: string, category: CategoryFilter, intents: readonly OnboardingIntentId[]): FeatureGroupDef[] {
	const needle = query.trim().toLocaleLowerCase();
	return orderGroupsByIntents(FEATURE_GROUPS, intents).filter((group) => category === "all" || group.id === category).flatMap((group) => {
		if (!needle) return [group];
		const features = group.features.filter(
			(feature) => feature.label.toLocaleLowerCase().includes(needle) || feature.description.toLocaleLowerCase().includes(needle),
		);
		return features.length > 0 ? [{ ...group, features }] : [];
	});
}

interface FeatureListControlsProps {
	query: string;
	onQueryChange: (query: string) => void;
	category: CategoryFilter;
	onCategoryChange: (category: CategoryFilter) => void;
}

function FeatureListControls({ query, onQueryChange, category, onCategoryChange }: FeatureListControlsProps) {
	const categoryRowRef = useDragScroll<HTMLDivElement>();
	const categories: { id: CategoryFilter; label: string }[] = [
		{ id: "all", label: "전체" },
		...FEATURE_GROUPS.map((group) => ({ id: group.id, label: group.label })),
	];
	return (
		<div className="flex flex-col gap-3">
			<InputGroup className="min-h-11 bg-input">
				<InputGroupAddon className="pl-3">
					<Search size={16} aria-hidden />
				</InputGroupAddon>
				<InputGroupInput
					value={query}
					onChange={(event) => onQueryChange(event.target.value)}
					placeholder="기능 검색"
					aria-label="기능 검색"
					className="min-h-11 text-base sm:text-sm"
				/>
			</InputGroup>
			<div ref={categoryRowRef} role="group" aria-label="기능 카테고리" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-0.5 scrollbar-none">
				{categories.map((item) => (
					<Button
						key={item.id}
						variant="state-toggle"
						size="sm"
						active={category === item.id}
						aria-pressed={category === item.id}
						onClick={() => onCategoryChange(item.id)}
						className="shrink-0 rounded-full pointer-coarse:min-h-11"
					>
						{item.label}
					</Button>
				))}
			</div>
		</div>
	);
}

export interface FeatureListProps {
	guildId: string;
	onSelect: (key: ServerTabKey) => void;
}

export function FeatureList({ guildId, onSelect }: FeatureListProps) {
	const router = useRouter();
	const { data: summary, error, patch, reload } = useServerSummary(guildId);
	const { channels } = useGuildChannels(guildId, true);
	const [query, setQuery] = useState("");
	const [category, setCategory] = useState<CategoryFilter>("all");
	const { data: onboarding } = useServerOnboarding(guildId);
	const intents = onboarding?.intents;
	const visibleGroups = useMemo(() => filterFeatureGroups(query, category, intents ?? []), [query, category, intents]);

	if (!summary || error) {
		return (
			<FeaturePageFrame header={<FeatureListHeader />}>
				{error ? <PanelError error={error} onRetry={reload} /> : <FeatureListSkeleton />}
			</FeaturePageFrame>
		);
	}

	const lookups: FeatureStatusLookups = { channels };

	const handleAuthError = (err: unknown) => {
		if (err instanceof ApiError && err.status === 401) {
			router.push(loginPath(`/servers/${guildId}`));
		}
	};

	return (
		<FeaturePageFrame header={<FeatureListHeader />}>
			<div className="flex flex-col gap-5">
				<OnboardingChecklist guildId={guildId} summary={summary} onSelect={onSelect} />
				<FeatureListControls query={query} onQueryChange={setQuery} category={category} onCategoryChange={setCategory} />
				{visibleGroups.length === 0 && (
					<EmptyState size="sm" icon={Search} title="찾는 기능이 없어요" description="다른 이름으로 검색하거나 카테고리를 바꿔 보세요." />
				)}
				{visibleGroups.map((group) =>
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
							{group.features.map((feature) => {
								const row = {
									guildId,
									feature,
									summary,
									lookups,
									patchSummary: patch,
									reloadSummary: reload,
									onSelect,
									onAuthError: handleAuthError,
								};
								return feature.module ? (
									<ModuleRow key={feature.key} {...row} moduleId={feature.module} />
								) : (
									<FeatureListRow key={feature.key} {...row} />
								);
							})}
						</FeatureGroup>
					),
				)}
			</div>
		</FeaturePageFrame>
	);
}
