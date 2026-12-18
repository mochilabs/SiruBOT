"use client";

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
const COUNTING_CHANNEL_REQUIRED = "카운팅 채널 선택 필요";

function CountingSettingsPanel({ guildId }: { guildId: string }) {
	const panel = useSettingsPanel(guildId, toCountingForm, "카운팅 설정 저장됨");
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
		onCopy: "카운팅 켜짐",
		offCopy: "카운팅 꺼짐",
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
			title="카운팅"
			description="지정 채널에서 숫자 이어 세기"
			toggle={toggle}
			enabled={countingOn}
			blockedReason={countingBlocked ? COUNTING_CHANNEL_REQUIRED : undefined}
			notice={
				<InfoBox>
					<p>연속 입력·오답 시 1부터 초기화 (최고 기록 유지)</p>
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
							description="숫자가 아닌 메시지는 무시"
							error={countingBlocked ? COUNTING_CHANNEL_REQUIRED : undefined}
						>
							<ChannelSelect
								id={COUNTING_CHANNEL_ID}
								channels={channels}
								types={CHANNEL_TYPE_GROUP.chat}
								noneLabel="사용 안 함"
								value={form.countingChannelId ?? ""}
								onChange={(value: string) => patch({ countingChannelId: value || null })}
								placeholder="카운팅 채널 선택"
								disabled={saving || listUnavailable}
							/>
						</Field>
					</FeatureSection>
				</div>
			)}
		</SettingsPanel>
	);
}

export function CountingSettings({ guildId }: { guildId: string }) {
	return <CountingSettingsPanel guildId={guildId} />;
}
