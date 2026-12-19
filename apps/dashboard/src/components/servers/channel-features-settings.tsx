"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
	type ChannelToggle,
	channelToggleColumns,
	readChannelToggle,
	resolveChannelToggle,
	setChannelToggleValue,
} from "@sirubot/utils/guildSettingsContract";
import { type BotModuleId, isModuleDisabled } from "@sirubot/utils/modules";
import { STARBOARD_IGNORED_CHANNELS_MAX, type StarboardSettings } from "@sirubot/utils/starboard";
import { ArrowLeft, Hash, Layers, ListChecks, Search } from "lucide-react";

import { ListDetailLayout } from "@/components/layout/list-detail-layout";
import { CheckBoxIcon } from "@/components/motion/check-box-icon";
import { EmptyState } from "@/components/primitives/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import { useMinWidth } from "@/hooks/use-window-class";
import { toError } from "@/lib/api-error";
import {
	channelSwitchValue,
	groupByCategory,
	isException,
	matchesChannelQuery,
	NO_CATEGORY_NAME,
	onOffLabel,
	type ToggleChannel,
	toggleChannels,
} from "@/lib/channel-toggle-view";
import { useGuildResource } from "@/lib/swr";
import { cn } from "@/lib/utils";
import type { AiPolicy } from "@/types/settings";

import { aiFetcher, putAiPolicy } from "./ai-settings";
import { ChannelBulkDetail } from "./channel-features-bulk";
import { FeaturePage } from "./feature-page";
import { InstantSwitch, useInstantToggle } from "./instant-switch";
import { ChannelListError } from "./settings-shared";
import { putStarboard, starboardFetcher } from "./starboard-settings";

type FeatureId = "ai" | "emojiEnlarge" | "quote" | "embedFix" | "flight" | "starboard" | "musicCommands" | "commands";

interface ChannelFeature {
	id: FeatureId;
	label: string;
	/** Module whose disable switches this feature off everywhere; null for features outside any module. */
	module: BotModuleId | null;
	/** A channel where the feature always runs whatever its value (music commands in the panel channel). */
	alwaysOnChannelId?: string | null;
	toggle: ChannelToggle;
	/** Updates the cached value right away (optimistic or rollback). */
	apply: (toggle: ChannelToggle) => void;
	persist: (toggle: ChannelToggle) => Promise<unknown>;
}

const FEATURE_LABELS: Record<FeatureId, string> = {
	ai: "AI 채팅",
	emojiEnlarge: "이모지 확대",
	quote: "메시지 인용",
	embedFix: "임베드 복구",
	flight: "항공편 조회",
	starboard: "스타보드",
	musicCommands: "음악 명령어",
	commands: "그 밖의 명령어",
};

/** List entry for the server defaults, kept apart from channel ids (Discord snowflakes are digits only). */
const DEFAULTS_ID = "defaults";

/** Command scopes need at least one allowed channel when their default is off, or no channel could run them. */
const NEEDS_ALLOWED_CHANNEL: ReadonlySet<FeatureId> = new Set(["musicCommands", "commands"]);

const CHAT_TOOL_MODULE: Record<Exclude<FeatureId, "ai" | "starboard">, BotModuleId | null> = {
	emojiEnlarge: "utility",
	quote: "utility",
	embedFix: "utility",
	flight: "utility",
	musicCommands: "music",
	commands: null,
};

function useChannelFeatures(guildId: string) {
	const { settings, error: settingsError, isLoading: settingsLoading, save, syncCache, reload } = useGuildSettings(guildId);
	const ai = useGuildResource<AiPolicy>(guildId, "/ai", { fetcher: aiFetcher });

	const starboard = useGuildResource<StarboardSettings>(guildId, "/starboard", { fetcher: starboardFetcher });

	const chatTool = (id: Exclude<FeatureId, "ai" | "starboard">): ChannelFeature | null =>
		settings && {
			id,
			label: FEATURE_LABELS[id],
			module: CHAT_TOOL_MODULE[id],
			alwaysOnChannelId: id === "musicCommands" ? settings.panelChannelId : null,
			toggle: readChannelToggle(settings, id),
			apply: (toggle) => syncCache(channelToggleColumns(id, toggle)),
			persist: (toggle) => save(channelToggleColumns(id, toggle)),
		};

	const aiFeature: ChannelFeature | null = ai.data
		? {
				id: "ai",
				label: FEATURE_LABELS.ai,
				module: "ai",
				toggle: { enabled: ai.data.enabled, enabledChannelIds: ai.data.enabledChannelIds, disabledChannelIds: ai.data.disabledChannelIds },
				apply: (toggle) => void ai.mutate((prev) => (prev ? { ...prev, ...toggle } : prev), { revalidate: false }),
				persist: async (toggle) => {
					const policy = await putAiPolicy(ai.guildUrl, toggle, ai.redirectToLogin);
					await ai.mutate(policy, { revalidate: false });
					return policy;
				},
			}
		: null;

	// Starboard counts every channel except the ignored ones, so it reads as a toggle that is on by default; it only shows once a starboard channel is set.
	const starboardFeature: ChannelFeature | null | undefined = starboard.data
		? starboard.data.channelId
			? {
					id: "starboard",
					label: FEATURE_LABELS.starboard,
					module: "community",
					toggle: { enabled: true, enabledChannelIds: [], disabledChannelIds: starboard.data.ignoredChannelIds },
					apply: (toggle) => void starboard.mutate((prev) => (prev ? { ...prev, ignoredChannelIds: toggle.disabledChannelIds } : prev), { revalidate: false }),
					persist: async (toggle) => {
						if (toggle.disabledChannelIds.length > STARBOARD_IGNORED_CHANNELS_MAX) throw new Error(`스타보드를 끈 채널은 최대 ${STARBOARD_IGNORED_CHANNELS_MAX}개예요.`);
						const saved = await putStarboard(starboard.guildUrl, { ignoredChannelIds: toggle.disabledChannelIds }, starboard.redirectToLogin);
						await starboard.mutate(saved, { revalidate: false });
						return saved;
					},
				}
			: null
		: starboard.error
			? null
			: undefined;

	const required = [aiFeature, chatTool("emojiEnlarge"), chatTool("quote"), chatTool("embedFix"), chatTool("flight"), chatTool("musicCommands"), chatTool("commands")];
	const ready = required.every((feature): feature is ChannelFeature => feature !== null) && starboardFeature !== undefined;
	const features = [...required.slice(0, 5), ...(starboardFeature ? [starboardFeature] : []), ...required.slice(5)];
	const error = settingsError ?? (ai.error ? toError(ai.error, "AI 설정을 불러오지 못했어요.") : null);

	return {
		features: ready ? (features as ChannelFeature[]) : null,
		disabledModules: settings?.disabledModules ?? [],
		loading: !ready && !error && (settingsLoading || ai.isLoading || starboard.isLoading),
		error,
		reload: () => {
			reload();
			void ai.mutate();
			void starboard.mutate();
		},
	};
}

export function ChannelFeaturesSettings({ guildId }: { guildId: string }) {
	const { features, disabledModules, loading, error, reload } = useChannelFeatures(guildId);
	const { channels: rawChannels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId);
	const list = useMemo(() => (rawChannels ? toggleChannels(rawChannels) : null), [rawChannels]);
	// The server sidebar already takes a pane, so list and detail sit side by side from large.
	const twoPane = useMinWidth("large");
	const [query, setQuery] = useState("");
	const [pickedId, setPickedId] = useState<string | null>(null);
	const [selecting, setSelecting] = useState(false);
	const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
	const [bulkOpen, setBulkOpen] = useState(false);

	const visible = useMemo(() => (list ? list.channels.filter((channel) => matchesChannelQuery(channel, categoryNameOf(channel, list.categories), query)) : []), [list, query]);
	const defaultsPicked = pickedId === DEFAULTS_ID;
	const picked = list?.channels.find((channel) => channel.id === pickedId) ?? null;
	const selectedChannels = useMemo(() => list?.channels.filter((channel) => selectedIds.has(channel.id)) ?? [], [list, selectedIds]);

	const startSelecting = (next: boolean) => {
		setSelecting(next);
		setSelectedIds(new Set(next && picked ? [picked.id] : []));
		setBulkOpen(false);
	};
	const toggleSelected = (ids: readonly string[], select: boolean) =>
		setSelectedIds((current) => {
			const next = new Set(current);
			for (const id of ids) {
				if (select) next.add(id);
				else next.delete(id);
			}
			return next;
		});

	const tree = list && features && (
		<ChannelTree
			channels={visible}
			categories={list.categories}
			features={features}
			query={query}
			onQuery={setQuery}
			activeId={twoPane && !selecting ? (defaultsPicked ? DEFAULTS_ID : (picked?.id ?? null)) : null}
			onPick={setPickedId}
			selecting={selecting}
			onSelecting={startSelecting}
			selectedIds={selectedIds}
			onToggleSelected={toggleSelected}
			onOpenBulk={twoPane ? null : () => setBulkOpen(true)}
		/>
	);

	const placeholder = (
		<EmptyState
			size="sm"
			className="bg-transparent"
			icon={selecting ? ListChecks : Hash}
			title={selecting ? "바꿀 채널을 골라 주세요" : "채널을 골라 주세요"}
			description={selecting ? "카테고리 이름을 누르면 그 카테고리의 채널을 모두 골라요." : "채널마다 어떤 기능이 켜져 있는지 보여 줘요."}
		/>
	);

	const detail =
		features && list
			? selecting
				? selectedChannels.length > 0
					? (twoPane || bulkOpen) && (
							<ChannelBulkDetail
								channels={selectedChannels}
								features={features}
								disabledModules={disabledModules}
								onClear={() => startSelecting(false)}
								onBack={twoPane ? null : () => setBulkOpen(false)}
							/>
						)
					: twoPane && placeholder
				: defaultsPicked
					? <DefaultsDetail features={features} disabledModules={disabledModules} onBack={twoPane ? null : () => setPickedId(null)} />
					: picked
					? (
							<ChannelDetail
								key={picked.id}
								channel={picked}
								categoryName={categoryNameOf(picked, list.categories)}
								features={features}
								disabledModules={disabledModules}
								onBack={twoPane ? null : () => setPickedId(null)}
							/>
						)
					: twoPane && placeholder
			: null;
	const showDetail = selecting ? bulkOpen && selectedChannels.length > 0 : defaultsPicked || picked !== null;

	return (
		<FeaturePage
			header={{ title: "채널별 기능" }}
			loading={loading || (!features && !error)}
			error={error}
			onRetry={reload}
		>
			{channelsError ? (
				<ChannelListError error={channelsError} onRetry={reloadChannels} />
			) : !list ? (
				<p className="text-sm text-muted-foreground">채널 목록을 불러오고 있어요...</p>
			) : list.channels.length === 0 ? (
				<EmptyState size="sm" icon={Hash} title="텍스트 채널이 아직 없어요" description="Discord에서 텍스트 채널을 만들면 여기에 보여요." />
			) : (
				<ListDetailLayout
					list={tree}
					// The channel list is long, so it scrolls with the page while the picked channel stays in view.
					stickyList={false}
					detail={detail && <div className="large:sticky large:top-(--pane-sticky-top) large:max-h-(--pane-max-h) large:overflow-y-auto">{detail}</div>}
					splitAt="large"
					compactView={showDetail ? "detail" : "list"}
					listLabel="채널 목록"
				/>
			)}
		</FeaturePage>
	);
}

function categoryNameOf(channel: ToggleChannel, categories: ReadonlyMap<string, string>): string {
	return channel.categoryId ? (categories.get(channel.categoryId) ?? NO_CATEGORY_NAME) : NO_CATEGORY_NAME;
}

function differingCount(features: readonly ChannelFeature[], channelId: string): number {
	return features.filter((feature) => isException(feature.toggle, channelId)).length;
}

function SelectBox({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
	return (
		<>
			<input type="checkbox" className="peer sr-only" aria-label={label} checked={checked} onChange={(event) => onChange(event.target.checked)} />
			<CheckBoxIcon checked={checked} className="peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
		</>
	);
}

function ChannelTree({
	channels,
	categories,
	features,
	query,
	onQuery,
	activeId,
	onPick,
	selecting,
	onSelecting,
	selectedIds,
	onToggleSelected,
	onOpenBulk,
}: {
	channels: ToggleChannel[];
	categories: ReadonlyMap<string, string>;
	features: readonly ChannelFeature[];
	query: string;
	onQuery: (query: string) => void;
	activeId: string | null;
	onPick: (id: string) => void;
	selecting: boolean;
	onSelecting: (selecting: boolean) => void;
	selectedIds: ReadonlySet<string>;
	onToggleSelected: (ids: readonly string[], select: boolean) => void;
	onOpenBulk: (() => void) | null;
}) {
	const groups = groupByCategory(channels, categories);
	const rowClass = "flex min-h-10 items-center gap-2 rounded-row px-3 py-2 text-left text-sm transition-colors duration-fast pointer-coarse:min-h-11";

	return (
		<nav aria-label="채널 목록" className="flex flex-col gap-3">
			<div className="flex items-center gap-2">
				<InputGroup className="min-w-0 flex-1 bg-input">
					<InputGroupAddon className="pl-3">
						<Search size={16} aria-hidden />
					</InputGroupAddon>
					<InputGroupInput type="search" value={query} onChange={(event: React.ChangeEvent<HTMLInputElement>) => onQuery(event.target.value)} placeholder="채널 검색" aria-label="채널 검색" />
				</InputGroup>
				<Button
					variant="ghost"
					size="sm"
					className="shrink-0 pointer-coarse:min-h-11"
					icon={selecting ? undefined : <ListChecks size={16} aria-hidden />}
					aria-pressed={selecting}
					onClick={() => onSelecting(!selecting)}
				>
					{selecting ? "완료" : "여러 개"}
				</Button>
			</div>
			{selecting && (
				<div className="flex min-h-10 items-center gap-2 px-3 text-xs text-muted-foreground">
					<span aria-live="polite" className="flex-1">
						{selectedIds.size > 0 ? `${selectedIds.size}개 골랐어요` : "바꿀 채널을 골라요"}
					</span>
					{onOpenBulk && (
						<Button variant="secondary" size="sm" className="pointer-coarse:min-h-11" disabled={selectedIds.size === 0} onClick={onOpenBulk}>
							한 번에 바꾸기
						</Button>
					)}
				</div>
			)}
			{!selecting && (
				<button
					type="button"
					aria-current={activeId === DEFAULTS_ID ? "true" : undefined}
					onClick={() => onPick(DEFAULTS_ID)}
					className={cn(rowClass, activeId === DEFAULTS_ID ? "bg-accent font-semibold text-accent-foreground" : "state-layer text-foreground")}
				>
					<Layers size={14} aria-hidden className="shrink-0 opacity-70" />
					<span className="min-w-0 flex-1 truncate">서버 기본값</span>
					<span className="shrink-0 text-xs text-muted-foreground">모든 채널</span>
				</button>
			)}
			{groups.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">맞는 채널이 없어요.</p>}
			{groups.map((group) => {
				const ids = group.channels.map((channel) => channel.id);
				const allSelected = ids.every((id) => selectedIds.has(id));
				return (
					<div key={group.key} className="flex flex-col gap-0.5">
						{selecting ? (
							<label className={cn(rowClass, "state-layer cursor-pointer text-xs font-semibold text-muted-foreground")}>
								<SelectBox checked={allSelected} label={`${group.name} 채널 모두 고르기`} onChange={(next) => onToggleSelected(ids, next)} />
								<span className="min-w-0 flex-1 truncate">{group.name}</span>
							</label>
						) : (
							<p className="px-3 pt-1 text-xs font-semibold text-muted-foreground">{group.name}</p>
						)}
						{group.channels.map((channel) => {
							const differing = differingCount(features, channel.id);
							const badge = differing > 0 && (
								<Badge size="sm" variant="default" className="shrink-0 tabular-nums">
									{differing}개 다름
								</Badge>
							);
							if (selecting) {
								return (
									<label key={channel.id} className={cn(rowClass, "state-layer cursor-pointer text-foreground")}>
										<SelectBox checked={selectedIds.has(channel.id)} label={`#${channel.name} 고르기`} onChange={(next) => onToggleSelected([channel.id], next)} />
										<span className="min-w-0 flex-1 truncate">{channel.name}</span>
										{badge}
									</label>
								);
							}
							const active = channel.id === activeId;
							return (
								<button
									key={channel.id}
									type="button"
									aria-current={active ? "true" : undefined}
									onClick={() => onPick(channel.id)}
									className={cn(rowClass, active ? "bg-accent font-semibold text-accent-foreground" : "state-layer text-foreground")}
								>
									<Hash size={14} aria-hidden className="shrink-0 opacity-70" />
									<span className="min-w-0 flex-1 truncate">{channel.name}</span>
									{badge}
								</button>
							);
						})}
					</div>
				);
			})}
		</nav>
	);
}

function ChannelDetail({
	channel,
	categoryName,
	features,
	disabledModules,
	onBack,
}: {
	channel: ToggleChannel;
	categoryName: string;
	features: readonly ChannelFeature[];
	disabledModules: readonly string[];
	onBack: (() => void) | null;
}) {
	const differing = differingCount(features, channel.id);
	const sectionRef = useRef<HTMLElement>(null);
	const compact = onBack !== null;
	// On narrow screens the detail replaces the list, which may have been scrolled far down.
	useEffect(() => {
		if (compact) sectionRef.current?.scrollIntoView({ block: "start" });
	}, [compact]);
	return (
		<section ref={sectionRef} aria-labelledby={`channel-${channel.id}`} className="flex scroll-mt-24 flex-col gap-4">
			{onBack && (
				<Button variant="ghost" size="sm" className="-ml-2 self-start pointer-coarse:min-h-11" icon={<ArrowLeft size={16} aria-hidden />} onClick={onBack}>
					채널 목록
				</Button>
			)}
			<div className="flex flex-col gap-1">
				<h3 id={`channel-${channel.id}`} className="flex items-center gap-1.5 text-lg font-bold text-foreground">
					<Hash size={18} aria-hidden className="shrink-0 text-muted-foreground" />
					<span className="min-w-0 truncate">{channel.name}</span>
				</h3>
				<p className="text-xs text-muted-foreground">
					{categoryName} · {differing > 0 ? `기본값과 다른 기능 ${differing}개` : "모든 기능이 기본값을 따라요"}
				</p>
			</div>
			<ul className="flex flex-col divide-y divide-border-subtle">
				{features.map((feature) => (
					<ChannelFeatureRow key={feature.id} channel={channel} feature={feature} moduleOff={feature.module !== null && isModuleDisabled(disabledModules, feature.module)} />
				))}
			</ul>
			<p className="text-xs text-muted-foreground">서버 기본값은 목록 맨 위 &lsquo;서버 기본값&rsquo;에서, 자세한 옵션은 각 기능 페이지에서 바꿔요.</p>
		</section>
	);
}

function ChannelFeatureRow({ channel, feature, moduleOff }: { channel: ToggleChannel; feature: ChannelFeature; moduleOff: boolean }) {
	const { toggle } = feature;
	const on = resolveChannelToggle(toggle, channel.id);
	const exception = isException(toggle, channel.id);
	const before = useRef(toggle);
	const resetCopy = `#${channel.name}에서 ${feature.label} 기본값(${onOffLabel(toggle.enabled)})으로 되돌렸어요.`;

	const binding = useInstantToggle({
		key: `channel-feature:${feature.id}:${channel.id}`,
		label: `#${channel.name} ${feature.label}`,
		checked: on,
		// Switching an exception to the default value is the same as "기본값으로": the channel value is cleared.
		onCopy: exception && toggle.enabled ? resetCopy : `#${channel.name}에서 ${feature.label}을(를) 켰어요.`,
		offCopy: exception && !toggle.enabled ? resetCopy : `#${channel.name}에서 ${feature.label}을(를) 껐어요.`,
		onOptimistic: (next) => {
			before.current = feature.toggle;
			feature.apply(setChannelToggleValue(before.current, channel.id, channelSwitchValue(before.current, next)));
		},
		write: (next) => feature.persist(setChannelToggleValue(before.current, channel.id, channelSwitchValue(before.current, next))),
		onRollback: () => feature.apply(before.current),
	});

	const alwaysOn = !moduleOff && feature.alwaysOnChannelId === channel.id;
	const state = moduleOff
		? "모듈이 꺼져 있어서 동작하지 않아요"
		: alwaysOn
			? "고정 패널 채널이라 항상 쓸 수 있어요"
			: exception
				? `이 채널만 ${onOffLabel(on)}`
				: `기본값 · ${onOffLabel(on)}`;

	return (
		<li className="flex min-h-14 items-center gap-3 py-2.5">
			<div className="min-w-0 flex-1">
				<p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
					{feature.label}
					{exception && !moduleOff && (
						<Badge size="sm" variant="warning">
							예외
						</Badge>
					)}
				</p>
				<p className={cn("text-xs", moduleOff ? "text-warning-foreground" : "text-muted-foreground")}>{state}</p>
			</div>
			{exception && !moduleOff && (
				<Button variant="ghost" size="sm" className="shrink-0 pointer-coarse:min-h-11" disabled={binding.pending} onClick={() => binding.onToggle(toggle.enabled)}>
					기본값으로
				</Button>
			)}
			<InstantSwitch binding={{ ...binding, checked: binding.checked || alwaysOn, locked: binding.locked || moduleOff || alwaysOn }} aria-label={`#${channel.name}에서 ${feature.label}`} />
		</li>
	);
}

function DefaultsDetail({ features, disabledModules, onBack }: { features: readonly ChannelFeature[]; disabledModules: readonly string[]; onBack: (() => void) | null }) {
	const sectionRef = useRef<HTMLElement>(null);
	const compact = onBack !== null;
	useEffect(() => {
		if (compact) sectionRef.current?.scrollIntoView({ block: "start" });
	}, [compact]);
	return (
		<section ref={sectionRef} aria-labelledby="channel-defaults" className="flex scroll-mt-24 flex-col gap-4">
			{onBack && (
				<Button variant="ghost" size="sm" className="-ml-2 self-start pointer-coarse:min-h-11" icon={<ArrowLeft size={16} aria-hidden />} onClick={onBack}>
					채널 목록
				</Button>
			)}
			<div className="flex flex-col gap-1">
				<h3 id="channel-defaults" className="flex items-center gap-1.5 text-lg font-bold text-foreground">
					<Layers size={18} aria-hidden className="shrink-0 text-muted-foreground" />
					<span className="min-w-0 truncate">서버 기본값</span>
				</h3>
				<p className="text-xs text-muted-foreground">채널마다 따로 정하지 않으면 모든 채널이 이 값을 따라요.</p>
			</div>
			<ul className="flex flex-col divide-y divide-border-subtle">
				{features.map((feature) => (
					<DefaultFeatureRow key={feature.id} feature={feature} moduleOff={feature.module !== null && isModuleDisabled(disabledModules, feature.module)} />
				))}
			</ul>
		</section>
	);
}

function DefaultFeatureRow({ feature, moduleOff }: { feature: ChannelFeature; moduleOff: boolean }) {
	const { toggle } = feature;
	const before = useRef(toggle);
	const differing = toggle.enabled ? toggle.disabledChannelIds.length : toggle.enabledChannelIds.length;
	// Starboard has no server default: it counts every channel except the ones turned off.
	const fixedOn = feature.id === "starboard";
	const needsChannel = NEEDS_ALLOWED_CHANNEL.has(feature.id) && toggle.enabled && toggle.enabledChannelIds.length === 0;

	const binding = useInstantToggle({
		key: `channel-default:${feature.id}`,
		label: `${feature.label} 기본값`,
		checked: toggle.enabled,
		onCopy: `이제 모든 채널에서 ${feature.label}을(를) 기본으로 켜요.`,
		offCopy: `이제 모든 채널에서 ${feature.label}을(를) 기본으로 꺼요.`,
		onOptimistic: (next) => {
			before.current = feature.toggle;
			feature.apply({ ...before.current, enabled: next });
		},
		write: (next) => feature.persist({ ...before.current, enabled: next }),
		onRollback: () => feature.apply(before.current),
	});

	const state = moduleOff
		? "모듈이 꺼져 있어서 동작하지 않아요"
		: fixedOn
			? "모든 채널에서 동작하고, 채널마다 끌 수 있어요"
			: needsChannel
				? "끄려면 먼저 쓸 채널을 하나 이상 켜 주세요"
				: differing > 0
					? `${onOffLabel(toggle.enabled)} · 다르게 정한 채널 ${differing}개`
					: onOffLabel(toggle.enabled);

	return (
		<li className="flex min-h-14 items-center gap-3 py-2.5">
			<div className="min-w-0 flex-1">
				<p className="text-sm font-semibold text-foreground">{feature.label}</p>
				<p className={cn("text-xs", moduleOff ? "text-warning-foreground" : "text-muted-foreground")}>{state}</p>
			</div>
			<InstantSwitch binding={{ ...binding, locked: binding.locked || moduleOff || fixedOn || needsChannel }} aria-label={`${feature.label} 기본값`} />
		</li>
	);
}
