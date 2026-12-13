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
import { ArrowLeft, Hash, Search } from "lucide-react";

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
import { FeaturePage } from "./feature-page";
import { InstantSwitch, useInstantToggle } from "./instant-switch";
import { ChannelListError } from "./settings-shared";

type FeatureId = "ai" | "emojiEnlarge" | "quote" | "embedFix";

interface ChannelFeature {
	id: FeatureId;
	label: string;
	module: BotModuleId;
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
};

function useChannelFeatures(guildId: string) {
	const { settings, error: settingsError, isLoading: settingsLoading, save, syncCache, reload } = useGuildSettings(guildId);
	const ai = useGuildResource<AiPolicy>(guildId, "/ai", { fetcher: aiFetcher });

	const chatTool = (id: Exclude<FeatureId, "ai">): ChannelFeature | null =>
		settings && {
			id,
			label: FEATURE_LABELS[id],
			module: "utility",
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

	const features = [aiFeature, chatTool("emojiEnlarge"), chatTool("quote"), chatTool("embedFix")];
	const ready = features.every((feature): feature is ChannelFeature => feature !== null);
	const error = settingsError ?? (ai.error ? toError(ai.error, "AI 설정을 불러오지 못했어요.") : null);

	return {
		features: ready ? (features as ChannelFeature[]) : null,
		disabledModules: settings?.disabledModules ?? [],
		loading: !ready && !error && (settingsLoading || ai.isLoading),
		error,
		reload: () => {
			reload();
			void ai.mutate();
		},
	};
}

export function ChannelFeaturesSettings({ guildId }: { guildId: string }) {
	const { features, disabledModules, loading, error, reload } = useChannelFeatures(guildId);
	const { channels: rawChannels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId);
	const list = useMemo(() => (rawChannels ? toggleChannels(rawChannels) : null), [rawChannels]);
	const wide = useMinWidth("lg");
	const [query, setQuery] = useState("");
	const [pickedId, setPickedId] = useState<string | null>(null);

	const visible = useMemo(() => (list ? list.channels.filter((channel) => matchesChannelQuery(channel, categoryNameOf(channel, list.categories), query)) : []), [list, query]);
	const picked = visible.find((channel) => channel.id === pickedId) ?? null;
	// Wide screens show a channel from the (searched) list; narrow ones show the list until one is picked.
	const selected = picked ?? (wide ? (visible[0] ?? null) : null);

	const tree = list && features && (
		<ChannelTree
			channels={visible}
			categories={list.categories}
			features={features}
			query={query}
			onQuery={setQuery}
			selectedId={selected?.id ?? null}
			onSelect={setPickedId}
		/>
	);

	const detail = selected && features && list && (
		<ChannelDetail
			key={selected.id}
			channel={selected}
			categoryName={categoryNameOf(selected, list.categories)}
			features={features}
			disabledModules={disabledModules}
			onBack={wide ? null : () => setPickedId(null)}
		/>
	);

	return (
		<FeaturePage
			header={{ title: "채널별 기능", description: "채널마다 AI 채팅과 채팅 유틸이 동작하는지 보고 바꿔요." }}
			loading={loading || (!features && !error)}
			error={error}
			onRetry={reload}
		>
			{channelsError ? (
				<ChannelListError error={channelsError} onRetry={reloadChannels} />
			) : !list ? (
				<p className="text-sm text-muted-foreground">채널 목록을 불러오는 중...</p>
			) : list.channels.length === 0 ? (
				<EmptyState size="sm" icon={Hash} title="텍스트 채널이 아직 없어요" description="디스코드에서 텍스트 채널을 만들면 여기에 보여요." />
			) : wide ? (
				<div className="grid grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)] gap-6">
					<div className="min-w-0 border-r border-border-subtle pr-4">{tree}</div>
					{/* The list scrolls with the page; the short detail stays in view next to it. */}
					<div className="sticky top-(--pane-sticky-top) min-w-0 self-start">{detail ?? <p className="text-sm text-muted-foreground">검색과 맞는 채널이 없어요.</p>}</div>
				</div>
			) : (
				(detail ?? tree)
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

function ChannelTree({
	channels,
	categories,
	features,
	query,
	onQuery,
	selectedId,
	onSelect,
}: {
	channels: ToggleChannel[];
	categories: ReadonlyMap<string, string>;
	features: readonly ChannelFeature[];
	query: string;
	onQuery: (query: string) => void;
	selectedId: string | null;
	onSelect: (id: string) => void;
}) {
	const groups = groupByCategory(channels, categories);

	return (
		<nav aria-label="채널 목록" className="flex flex-col gap-3">
			<InputGroup className="bg-input">
				<InputGroupAddon className="pl-3">
					<Search size={16} aria-hidden />
				</InputGroupAddon>
				<InputGroupInput type="search" value={query} onChange={(event: React.ChangeEvent<HTMLInputElement>) => onQuery(event.target.value)} placeholder="채널 검색" aria-label="채널 검색" />
			</InputGroup>
			{groups.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">맞는 채널이 없어요.</p>}
			{groups.map((group) => (
				<div key={group.key} className="flex flex-col gap-0.5">
					<p className="px-3 pt-1 text-xs font-semibold text-muted-foreground">{group.name}</p>
					{group.channels.map((channel) => {
						const differing = differingCount(features, channel.id);
						const active = channel.id === selectedId;
						return (
							<button
								key={channel.id}
								type="button"
								aria-current={active ? "true" : undefined}
								onClick={() => onSelect(channel.id)}
								className={cn(
									"flex min-h-10 items-center gap-2 rounded-row px-3 py-2 text-left text-sm transition-colors duration-fast pointer-coarse:min-h-11",
									active ? "bg-accent font-semibold text-accent-foreground" : "state-layer text-foreground",
								)}
							>
								<Hash size={14} aria-hidden className="shrink-0 opacity-70" />
								<span className="min-w-0 flex-1 truncate">{channel.name}</span>
								{differing > 0 && (
									<Badge size="sm" variant="default" className="shrink-0 tabular-nums">
										{differing}개 다름
									</Badge>
								)}
							</button>
						);
					})}
				</div>
			))}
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
					<ChannelFeatureRow key={feature.id} channel={channel} feature={feature} moduleOff={isModuleDisabled(disabledModules, feature.module)} />
				))}
			</ul>
			<p className="text-xs text-muted-foreground">서버 기본값과 자세한 옵션은 각 기능 페이지에서 바꿔요.</p>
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
		onCopy: exception && toggle.enabled ? resetCopy : `#${channel.name}에서 ${feature.label} 켜짐으로 바꿨어요.`,
		offCopy: exception && !toggle.enabled ? resetCopy : `#${channel.name}에서 ${feature.label} 꺼짐으로 바꿨어요.`,
		onOptimistic: (next) => {
			before.current = feature.toggle;
			feature.apply(setChannelToggleValue(before.current, channel.id, channelSwitchValue(before.current, next)));
		},
		write: (next) => feature.persist(setChannelToggleValue(before.current, channel.id, channelSwitchValue(before.current, next))),
		onRollback: () => feature.apply(before.current),
	});

	const state = moduleOff ? "모듈이 꺼져 있어서 동작하지 않아요" : exception ? `이 채널만 ${onOffLabel(on)}` : `기본값 · ${onOffLabel(on)}`;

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
			<InstantSwitch binding={{ ...binding, locked: binding.locked || moduleOff }} aria-label={`#${channel.name}에서 ${feature.label}`} />
		</li>
	);
}
