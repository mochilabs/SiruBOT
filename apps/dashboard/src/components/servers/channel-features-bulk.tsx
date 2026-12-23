"use client";

import { useState } from "react";
import { type ChannelToggle } from "@sirubot/utils/guildSettingsContract";
import { type BotModuleId, isModuleDisabled } from "@sirubot/utils/modules";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { countSelection, restoreChannelsValue, setChannelsValue, type ToggleChannel } from "@/lib/channel-toggle-view";
import { notifyApiError, notifySaved, notifyUndoable } from "@/lib/notify";
import { cn } from "@/lib/utils";

import { getInstantSavesInFlight, trackInstantSave, useInstantSavesInFlight } from "./settings-shared";

export interface BulkFeature {
	id: string;
	label: string;
	module: BotModuleId | null;
	alwaysOnChannelId?: string | null;
	toggle: ChannelToggle;
	/** The toggle as it is now, also from an undo toast that outlived the row. */
	latest: () => ChannelToggle;
	apply: (toggle: ChannelToggle) => void;
	persist: (toggle: ChannelToggle) => Promise<unknown>;
}

type BulkValue = boolean | null;

const NAMES_SHOWN = 4;

const ACTIONS: ReadonlyArray<{ value: BulkValue; label: string; done: string }> = [
	{ value: true, label: "켜기", done: "켰어요" },
	{ value: false, label: "끄기", done: "껐어요" },
	{ value: null, label: "기본값으로", done: "기본값으로 되돌렸어요" },
];

function selectionTitle(channels: readonly ToggleChannel[]): string {
	const names = channels.slice(0, NAMES_SHOWN).map((channel) => `#${channel.name}`);
	const rest = channels.length - names.length;
	return rest > 0 ? `${names.join(", ")} 외 ${rest}개` : names.join(", ");
}

/** Writes one feature for every selected channel in a single save, with undo. */
function useBulkWrite(feature: BulkFeature, channelIds: readonly string[]) {
	const [pending, setPending] = useState(false);

	const write = (next: ChannelToggle, previous: ChannelToggle, onDone: () => void) => {
		if (getInstantSavesInFlight() > 0) return;
		setPending(true);
		feature.apply(next);
		void trackInstantSave(feature.persist(next))
			.then(onDone, (error: unknown) => {
				feature.apply(previous);
				notifyApiError(error, `${feature.label} 상태를 바꾸지 못했어요.`);
			})
			.finally(() => setPending(false));
	};

	const run = (action: (typeof ACTIONS)[number]) => {
		const previous = feature.latest();
		const next = setChannelsValue(previous, channelIds, action.value);
		write(next, previous, () =>
			notifyUndoable(`channel-bulk:${feature.id}`, `채널 ${channelIds.length}개에서 ${feature.label}을(를) ${action.done}.`, () => {
				const current = feature.latest();
				write(restoreChannelsValue(current, previous, channelIds), current, () => notifySaved("되돌렸어요.", null));
			}),
		);
	};

	return { pending, run };
}

function BulkFeatureRow({ feature, channelIds, moduleOff }: { feature: BulkFeature; channelIds: readonly string[]; moduleOff: boolean }) {
	const { pending, run } = useBulkWrite(feature, channelIds);
	const saving = useInstantSavesInFlight() > 0;
	const counts = countSelection(feature.toggle, channelIds);
	const includesPanel = Boolean(feature.alwaysOnChannelId && channelIds.includes(feature.alwaysOnChannelId));
	const disabledFor = (value: BulkValue) =>
		moduleOff ||
		pending ||
		saving ||
		(value === true && counts.off === 0) ||
		(value === false && counts.on === 0) ||
		(value === null && counts.exceptions === 0);

	return (
		<li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-3">
			<div className="min-w-0 flex-1">
				<p className="text-sm font-semibold text-foreground">{feature.label}</p>
				<p className={cn("text-xs", moduleOff ? "text-warning-foreground" : "text-muted-foreground")}>
					{moduleOff
						? "모듈이 꺼져 있어서 동작하지 않아요"
						: `켜짐 ${counts.on} · 꺼짐 ${counts.off}${counts.exceptions > 0 ? ` · 예외 ${counts.exceptions}` : ""}`}
					{includesPanel && !moduleOff && " · 고정 패널 채널 항상 활성"}
				</p>
			</div>
			<div role="group" aria-label={`선택한 채널의 ${feature.label}`} aria-busy={pending || undefined} className="flex shrink-0 gap-1">
				{ACTIONS.map((action) => (
					<Button
						key={action.label}
						variant="ghost"
						size="sm"
						className="pointer-coarse:min-h-11"
						disabled={disabledFor(action.value)}
						onClick={() => run(action)}
					>
						{action.label}
					</Button>
				))}
			</div>
		</li>
	);
}

export function ChannelBulkDetail({
	channels,
	features,
	disabledModules,
	onClear,
	onBack,
}: {
	channels: readonly ToggleChannel[];
	features: readonly BulkFeature[];
	disabledModules: readonly string[];
	onClear: () => void;
	onBack: (() => void) | null;
}) {
	const channelIds = channels.map((channel) => channel.id);
	return (
		<section aria-labelledby="channel-bulk-title" className="flex flex-col gap-4">
			{onBack && (
				<Button variant="ghost" size="sm" className="-ml-2 self-start pointer-coarse:min-h-11" icon={<ArrowLeft size={16} aria-hidden />} onClick={onBack}>
					채널 목록
				</Button>
			)}
			<div className="flex items-start gap-3">
				<div className="min-w-0 flex-1">
					<h3 id="channel-bulk-title" className="text-lg font-bold text-foreground">
						채널 {channels.length}개 한 번에 바꾸기</h3>
					<p className="truncate text-xs text-muted-foreground">{selectionTitle(channels)}</p>
				</div>
				<Button variant="ghost" size="sm" className="shrink-0 pointer-coarse:min-h-11" onClick={onClear}>
					선택 해제
				</Button>
			</div>
			<ul className="flex flex-col divide-y divide-border-subtle">
				{features.map((feature) => (
					<BulkFeatureRow
						key={feature.id}
						feature={feature}
						channelIds={channelIds}
						moduleOff={feature.module !== null && isModuleDisabled(disabledModules, feature.module)}
					/>
				))}
			</ul>
		</section>
	);
}
