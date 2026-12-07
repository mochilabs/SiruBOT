"use client";

import { ListOrdered } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { FeatureSection } from "./feature-layout";
import type { InstantToggleBinding } from "./instant-switch";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { ChannelListError, InfoBox } from "./settings-shared";
import { useFieldToggle } from "./use-field-toggle";

interface CountingForm {
	countingEnabled: boolean;
	countingChannelId: string | null;
}

const toCountingForm = (settings: GuildSettings): CountingForm => ({
	countingEnabled: settings.countingEnabled,
	countingChannelId: settings.countingChannelId,
});

const COUNTING_CHANNEL_ID = "counting-channel";
const COUNTING_CHANNEL_REQUIRED = "켜려면 카운팅할 채널을 골라 주세요.";

function CountingSettingsPanel({ guildId, onBack }: { guildId: string; onBack?: () => void }) {
	const panel = useSettingsPanel(guildId, toCountingForm, "카운팅 설정을 저장했어요.");
	const { patch, saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
	const { settings, save } = useGuildSettings(guildId);
	const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);
	const listUnavailable = channels === null;

	const countingOn = draft?.countingEnabled ?? false;
	const countingPendingEnable = countingOn && !settings?.countingEnabled;
	const countingBlocked = Boolean(draft?.countingEnabled && !draft.countingChannelId) && !(settings?.countingEnabled && !settings.countingChannelId);

	const countingToggle = useFieldToggle<Partial<CountingForm>>({
		key: "counting",
		label: "카운팅",
		onCopy: "카운팅을 켰어요.",
		offCopy: "카운팅을 껐어요.",
		checked: countingOn,
		locked: saving,
		current: { countingEnabled: countingOn },
		baseline: { countingEnabled: baseline?.countingEnabled ?? countingOn },
		fields: (next) => ({ countingEnabled: next }),
		commit: commitExternal,
		restore: restoreExternal,
		save,
		missing: () => (settings?.countingChannelId && draft?.countingChannelId ? null : COUNTING_CHANNEL_REQUIRED),
		onMissing: () => {
			patch({ countingEnabled: true });
			if (!draft?.countingChannelId) document.getElementById(COUNTING_CHANNEL_ID)?.focus();
		},
	});

	const toggle: InstantToggleBinding = {
		...countingToggle,
		onToggle: (next) => {
			if (!next && countingPendingEnable) patch({ countingEnabled: false });
			else countingToggle.onToggle(next);
		},
	};

	return (
		<SettingsPanel
			panel={panel}
			icon={<ListOrdered className="h-5 w-5" />}
			title="카운팅"
			description="지정 채널에서 멤버들이 숫자를 순서대로 세요."
			toggle={toggle}
			enabled={countingOn}
			blockedReason={countingBlocked ? COUNTING_CHANNEL_REQUIRED : undefined}
			onBack={onBack}
			notice={
				<InfoBox>
					<p>1부터 시작하고, 같은 사람이 연속으로 세거나 틀리면 1부터 다시 시작해요. 최고 기록은 남아요.</p>
				</InfoBox>
			}
		>
			{(form) => (
				<div className="flex flex-col gap-6">
					{channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}

					<FeatureSection title="카운팅할 채널">
						<Field
							htmlFor={COUNTING_CHANNEL_ID}
							label="동작 채널"
							description="이 채널에서만 카운팅이 동작해요. 잡담(숫자가 아닌 메시지)은 무시해요."
							error={countingBlocked ? COUNTING_CHANNEL_REQUIRED : undefined}
						>
							<ChannelSelect
								id={COUNTING_CHANNEL_ID}
								channels={channels}
								types={CHANNEL_TYPE_GROUP.chat}
								noneLabel="사용 안 함"
								value={form.countingChannelId ?? ""}
								onChange={(value: string) => patch({ countingChannelId: value || null })}
								placeholder="카운팅할 채널 선택"
								disabled={saving || listUnavailable}
							/>
						</Field>
					</FeatureSection>
				</div>
			)}
		</SettingsPanel>
	);
}

export function CountingSettings({ guildId, onBack }: { guildId: string; onBack?: () => void }) {
	return <CountingSettingsPanel guildId={guildId} onBack={onBack} />;
}
