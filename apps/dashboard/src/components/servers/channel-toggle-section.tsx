"use client";

import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type ChannelToggle, restoreChannelToggleDefault, setChannelToggleDefault } from "@sirubot/utils/guildSettingsContract";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { SkeletonLine } from "@/components/ui/skeleton";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import type { ApiError } from "@/lib/api-error";
import { countChannelToggle, countsSentence, defaultFlipImpact, defaultStateText, onOffLabel, toggleChannels } from "@/lib/channel-toggle-view";

import { FeatureSection } from "./feature-layout";
import type { InstantToggleBinding } from "./instant-switch";
import { ChannelListError, SelectServerTab } from "./settings-shared";
import { useFieldToggle } from "./use-field-toggle";

/** Server tab where each channel's features are listed and changed. */
export const CHANNEL_FEATURES_TAB = "channel-features";

interface ChannelToggleControlOptions {
	guildId: string;
	/** Undo-toast key prefix, unique per feature. */
	key: string;
	/** Feature name, e.g. "AI 채팅". */
	label: string;
	current: ChannelToggle;
	baseline: ChannelToggle;
	locked: boolean;
	/** Instant save: draft and baseline both take the value. */
	commit: (toggle: ChannelToggle) => void;
	restore: (form: ChannelToggle, baseline: ChannelToggle) => void;
	save: (toggle: ChannelToggle) => Promise<unknown>;
}

function flipCopy(label: string, next: boolean): string {
	return `${label} 기본값을 ${onOffLabel(next)}으로 바꿨어요.`;
}

/**
 * The feature page's header switch is the server default. Channel values are kept when it flips,
 * except the ones that become equal to the new default. Channels are changed one by one on the
 * channel tab, not here.
 */
export function useChannelToggleControl({ guildId, key, label, current, baseline, locked, commit, restore, save }: ChannelToggleControlOptions) {
	const { channels: rawChannels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId);
	const channels = useMemo(() => (rawChannels ? toggleChannels(rawChannels).channels : null), [rawChannels]);
	const [pendingFlip, setPendingFlip] = useState<boolean | null>(null);

	const currentRef = useRef(current);
	useEffect(() => {
		currentRef.current = current;
	});

	const flipOn = defaultFlipImpact(current, true, channels);
	const flipOff = defaultFlipImpact(current, false, channels);

	const defaultSwitch = useFieldToggle<ChannelToggle>({
		key: `${key}:default`,
		label: `${label} 기본값`,
		onCopy: flipCopy(label, true),
		offCopy: flipCopy(label, false),
		checked: current.enabled,
		locked,
		current,
		baseline,
		fields: (next) => setChannelToggleDefault(currentRef.current, next),
		commit,
		restore,
		save,
		undo: restoreChannelToggleDefault,
	});

	// Flipping the default changes every channel that follows it, so the switch asks first.
	const binding: InstantToggleBinding = {
		...defaultSwitch,
		onToggle: (next) => {
			const impact = next ? flipOn : flipOff;
			if (impact.switching === 0 && impact.cleared === 0 && impact.clearedGone === 0) defaultSwitch.onToggle(next);
			else setPendingFlip(next);
		},
	};

	const confirm = pendingFlip !== null && (
		<DefaultFlipDialog
			label={label}
			next={pendingFlip}
			impact={pendingFlip ? flipOn : flipOff}
			onCancel={() => setPendingFlip(null)}
			onConfirm={() => {
				setPendingFlip(null);
				defaultSwitch.onToggle(pendingFlip);
			}}
		/>
	);

	return {
		binding,
		stateText: defaultStateText(current, channels),
		section: {
			toggle: current,
			counts: channels ? countChannelToggle(current, channels) : null,
			channelsError,
			onRetryChannels: reloadChannels,
			confirm,
		},
	};
}

function DefaultFlipDialog({ label, next, impact, onCancel, onConfirm }: { label: string; next: boolean; impact: ReturnType<typeof defaultFlipImpact>; onCancel: () => void; onConfirm: () => void }) {
	const state = onOffLabel(next);
	return (
		<ResponsiveModal
			open
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
			title={`${label} 기본값을 ${state}으로 바꿀까요?`}
			dialogClassName="sm:max-w-md"
			footer={
				<>
					<Button variant="secondary" className="pointer-coarse:min-h-11" onClick={onCancel}>
						취소
					</Button>
					<Button variant="primary" className="pointer-coarse:min-h-11" onClick={onConfirm}>
						{state}으로 변경
					</Button>
				</>
			}
		>
			<div className="space-y-2 text-sm text-muted-foreground">
				<p className="font-medium text-foreground">
					{impact.switching === null
						? `기본값을 따르는 채널을 ${state}으로 변경`
						: `기본값을 따르는 채널 ${impact.switching}개가 ${state}으로 바뀌어요.`}
				</p>
				{impact.kept > 0 && <p>예외 {impact.kept}개 유지</p>}
			</div>
		</ResponsiveModal>
	);
}

export interface ChannelToggleSectionProps {
	toggle: ChannelToggle;
	counts: ReturnType<typeof countChannelToggle> | null;
	channelsError: ApiError | null;
	onRetryChannels: () => void;
	confirm: ReactNode;
	/** Extra line under the counts (feature-specific). */
	note?: ReactNode;
}

/** One line of numbers and a way to the channel tab. */
export function ChannelToggleSection({ counts, channelsError, onRetryChannels, confirm, note }: ChannelToggleSectionProps) {
	const selectTab = useContext(SelectServerTab);

	return (
		<FeatureSection title="채널">
			<div className="space-y-1 text-sm text-muted-foreground">
				{counts ? <p className="font-medium text-foreground">{countsSentence(counts)}</p> : channelsError ? null : <SkeletonLine width="16rem" height="h-5" />}
				{note && <p>{note}</p>}
			</div>
			{channelsError && <ChannelListError error={channelsError} onRetry={onRetryChannels} />}
			{selectTab && (
				<Button variant="secondary" size="sm" className="self-start pointer-coarse:min-h-11" icon={<ArrowRight size={14} aria-hidden />} onClick={() => selectTab(CHANNEL_FEATURES_TAB)}>
					채널별 기능 열기
				</Button>
			)}
			{confirm}
		</FeatureSection>
	);
}
