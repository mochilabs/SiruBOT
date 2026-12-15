"use client";

import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type ChannelToggle, setChannelToggleDefault } from "@sirubot/utils/guildSettingsContract";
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

function flipCopy(label: string, next: boolean, cleared: number): string {
	const base = `${label} 기본값을 ${onOffLabel(next)}으로 바꿨어요.`;
	return cleared > 0 ? `${base} 기본값과 같아진 채널 ${cleared}개는 정리했어요.` : base;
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
		onCopy: flipCopy(label, true, flipOn.cleared),
		offCopy: flipCopy(label, false, flipOff.cleared),
		checked: current.enabled,
		locked,
		current,
		baseline,
		fields: (next) => setChannelToggleDefault(currentRef.current, next),
		commit,
		restore,
		save,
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
	const verb = next ? "켜져요" : "꺼져요";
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
						{state}으로 바꾸기
					</Button>
				</>
			}
		>
			<div className="space-y-2 text-sm text-muted-foreground">
				<p className="font-medium text-foreground">
					{impact.switching === null
						? `따로 정한 채널을 뺀 모든 채널에서 ${verb}.`
						: impact.switching > 0
							? `기본값을 따르는 ${impact.switching}개 채널에서 ${verb}.`
							: `지금 기본값을 따르는 채널은 없어요.`}
				</p>
				{impact.cleared > 0 && <p>따로 정해 둔 채널 중 {impact.cleared}개는 기본값과 같아져서 정리돼요.</p>}
				{impact.clearedGone > 0 && <p>지워진 채널에 남아 있던 값 {impact.clearedGone}개도 정리돼요.</p>}
				{impact.kept > 0 && (
					<p>
						따로 {onOffLabel(!next)}으로 둔 채널 {impact.kept}개는 그대로예요.
					</p>
				)}
				<p>새로 만드는 채널도 {state} 상태로 시작해요.</p>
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
	buttonVariant?: "secondary" | "ghost";
}

/** Counts line, channel-tab link, and default-flip confirmation modal without an outer FeatureSection. */
export function ChannelToggleSummary({
	toggle,
	counts,
	channelsError,
	onRetryChannels,
	confirm,
	note,
	buttonVariant = "secondary",
}: ChannelToggleSectionProps) {
	const selectTab = useContext(SelectServerTab);

	return (
		<>
			<div className="space-y-1 text-sm text-muted-foreground">
				{counts ? <p className="font-medium text-foreground">{countsSentence(counts)}</p> : channelsError ? null : <SkeletonLine width="16rem" height="h-5" />}
				<p>
					새로 만드는 채널은 기본값({onOffLabel(toggle.enabled)})을 따라요. 채널마다 다르게 하려면 채널별 기능에서 바꿔요.
				</p>
				{note && <p>{note}</p>}
			</div>
			{channelsError && <ChannelListError error={channelsError} onRetry={onRetryChannels} />}
			{selectTab && (
				<Button
					variant={buttonVariant}
					size="sm"
					className={buttonVariant === "ghost" ? "-ml-2 self-start pointer-coarse:min-h-11" : "self-start pointer-coarse:min-h-11"}
					icon={<ArrowRight size={14} aria-hidden />}
					onClick={() => selectTab(CHANNEL_FEATURES_TAB)}
				>
					채널별 기능 열기
				</Button>
			)}
			{confirm}
		</>
	);
}

/** One line of numbers and a way to the channel tab. */
export function ChannelToggleSection(props: ChannelToggleSectionProps) {
	return (
		<FeatureSection title="채널">
			<ChannelToggleSummary {...props} />
		</FeatureSection>
	);
}
