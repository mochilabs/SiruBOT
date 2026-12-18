"use client";

import { useContext } from "react";
import { type ChannelToggle, channelToggleColumns, readChannelToggle } from "@sirubot/utils/guildSettingsContract";
import { ArrowRight, Globe, ListChecks } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { CHANNEL_FEATURES_TAB } from "./channel-toggle-section";
import { FeatureSection } from "./feature-layout";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { ChannelListError, SelectServerTab } from "./settings-shared";

/** Server tab where command channels are picked. */
export const COMMAND_CHANNELS_TAB = "command-channels";

type CommandScope = "musicCommands" | "commands";
type ScopeMode = "all" | "only";

type CommandChannelsForm = Pick<
	GuildSettings,
	| "musicCommandsEnabled"
	| "musicCommandsEnabledChannelIds"
	| "musicCommandsDisabledChannelIds"
	| "commandsEnabled"
	| "commandsEnabledChannelIds"
	| "commandsDisabledChannelIds"
>;

const toForm = (settings: GuildSettings): CommandChannelsForm => ({
	...channelToggleColumns("musicCommands", readChannelToggle(settings, "musicCommands")),
	...channelToggleColumns("commands", readChannelToggle(settings, "commands")),
});

const MODE_OPTIONS: readonly SegmentedOption<ScopeMode>[] = [
	{ value: "all", label: "모든 채널", icon: <Globe size={16} aria-hidden /> },
	{ value: "only", label: "지정 채널만", icon: <ListChecks size={16} aria-hidden /> },
];

const SCOPES: ReadonlyArray<{ id: CommandScope; title: string; label: string; description: string }> = [
	{
		id: "musicCommands",
		title: "음악 명령어",
		label: "음악 명령어",
		description: "/재생·/대기열 등 음악 명령어",
	},
	{
		id: "commands",
		title: "그 밖의 명령어",
		label: "명령어",
		description: "음악·관리 외 모든 명령어 (/설정·/도움말은 항상 허용)",
	},
];

/** "지정 채널만" with no channel would block the scope everywhere. */
export function emptyRestriction(form: CommandChannelsForm): CommandScope | null {
	return SCOPES.find(({ id }) => {
		const toggle = readChannelToggle(form as GuildSettings, id);
		return !toggle.enabled && toggle.enabledChannelIds.length === 0;
	})?.id ?? null;
}

function CommandScopeSection({
	scope,
	toggle,
	panelChannelId,
	channels,
	disabled,
	onChange,
}: {
	scope: (typeof SCOPES)[number];
	toggle: ChannelToggle;
	panelChannelId: string | null;
	channels: ReturnType<typeof useGuildChannels>["channels"];
	disabled: boolean;
	onChange: (toggle: ChannelToggle) => void;
}) {
	const selectTab = useContext(SelectServerTab);
	const mode: ScopeMode = toggle.enabled ? "all" : "only";
	const fieldId = `command-channels-${scope.id}`;
	const panelName = panelChannelId ? channels?.find((channel) => channel.id === panelChannelId)?.name : undefined;
	const panelNote =
		scope.id === "musicCommands" && panelChannelId
			? `고정 패널 채널${panelName ? ` #${panelName}` : ""}은 항상 허용`
			: null;

	return (
		<FeatureSection title={scope.title}>
			<p className="text-sm text-muted-foreground">{scope.description}</p>
			<Field label="허용 범위">
				<SegmentedControl
					label={`${scope.label} 허용 범위`}
					value={mode}
					options={MODE_OPTIONS}
					onChange={(next) =>
						onChange(next === "all" ? { enabled: true, enabledChannelIds: [], disabledChannelIds: [] } : { enabled: false, enabledChannelIds: [], disabledChannelIds: [] })
					}
					disabled={disabled}
				/>
			</Field>
			{mode === "only" ? (
				<Field
					htmlFor={fieldId}
					label="허용할 채널"
					description={panelNote ?? undefined}
					error={toggle.enabledChannelIds.length === 0 ? "최소 1개 채널 선택 필요" : undefined}
				>
					<ChannelSelect
						id={fieldId}
						multiple
						channels={channels}
						types={CHANNEL_TYPE_GROUP.chat}
						value={toggle.enabledChannelIds}
						onChange={(ids: string[]) => onChange({ enabled: false, enabledChannelIds: ids, disabledChannelIds: [] })}
						placeholder="채널 선택"
						disabled={disabled || channels === null}
					/>
				</Field>
			) : (
				(toggle.disabledChannelIds.length > 0 || panelNote) && (
					<p className="text-sm text-muted-foreground">
						{toggle.disabledChannelIds.length > 0 && `제외 채널 ${toggle.disabledChannelIds.length}개`}
						{toggle.disabledChannelIds.length > 0 && panelNote ? " " : ""}
						{panelNote}
					</p>
				)
			)}
			{selectTab && (
				<Button
					variant="ghost"
					size="sm"
					className="-ml-2 self-start pointer-coarse:min-h-11"
					icon={<ArrowRight size={14} aria-hidden />}
					onClick={() => selectTab(CHANNEL_FEATURES_TAB)}
				>
					채널별 설정
				</Button>
			)}
		</FeatureSection>
	);
}

export function CommandChannelsSettings({ guildId }: { guildId: string }) {
	const panel = useSettingsPanel(guildId, toForm, "명령어 채널 저장됨");
	const { patch, saving, form: draft } = panel;
	const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);
	const { settings } = useGuildSettings(guildId);
	const empty = draft ? emptyRestriction(draft) : null;

	return (
		<SettingsPanel
			panel={panel}
			title="명령어 채널"
			description="음악 및 일반 명령어 허용 채널 설정"
			blockedReason={empty ? `${SCOPES.find((scope) => scope.id === empty)?.title} 허용 채널 선택 필요` : undefined}
		>
			{(form) => (
				<div className="flex flex-col gap-6">
					{channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}
					{SCOPES.map((scope) => (
						<CommandScopeSection
							key={scope.id}
							scope={scope}
							toggle={readChannelToggle(form as GuildSettings, scope.id)}
							panelChannelId={settings?.panelChannelId ?? null}
							channels={channels}
							disabled={saving}
							onChange={(toggle) => patch(channelToggleColumns(scope.id, toggle))}
						/>
					))}
				</div>
			)}
		</SettingsPanel>
	);
}
