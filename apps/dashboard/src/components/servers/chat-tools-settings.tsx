"use client";

import { MessageSquare } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import type { ApiError } from "@/lib/api-error";
import type { DiscordChannelSummary } from "@/types/discord";
import type { ChatToolMode, GuildSettings } from "@/types/settings";

import { FeatureAdvanced, FeatureSection, SettingsToggleRow } from "./feature-layout";
import { InstantSwitch, type InstantToggleBinding } from "./instant-switch";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { ChannelListError, InfoBox, WarningBox } from "./settings-shared";
import { useFieldToggle } from "./use-field-toggle";

const SITE_TOGGLES = [
	{ value: "x", label: "X (트위터)" },
	{ value: "instagram", label: "인스타그램" },
	{ value: "booth", label: "BOOTH" },
	{ value: "tiktok", label: "TikTok" },
	{ value: "reddit", label: "Reddit" },
	{ value: "pixiv", label: "Pixiv" },
	{ value: "threads", label: "Threads" },
] as const;

const TRANSLATE_LANG_OPTIONS: ReadonlyArray<{ value: GuildSettings["embedFixTranslateLang"]; label: string }> = [
	{ value: "off", label: "번역 안 함" },
	{ value: "ko", label: "한국어" },
	{ value: "en", label: "영어 (English)" },
	{ value: "ja", label: "일본어 (日本語)" },
];
interface ChatToolsForm {
	emojiEnlargeMode: ChatToolMode;
	emojiEnlargeChannelIds: string[];
	quoteMode: ChatToolMode;
	quoteChannelIds: string[];
	embedFixMode: ChatToolMode;
	embedFixChannelIds: string[];
	embedFixSites: GuildSettings["embedFixSites"];
	embedFixSuppressOriginal: boolean;
	embedFixTranslateLang: GuildSettings["embedFixTranslateLang"];
	countingEnabled: boolean;
	countingChannelId: string | null;
}

const toChatToolsForm = (settings: GuildSettings): ChatToolsForm => ({
	emojiEnlargeMode: settings.emojiEnlargeMode,
	emojiEnlargeChannelIds: settings.emojiEnlargeChannelIds,
	quoteMode: settings.quoteMode,
	quoteChannelIds: settings.quoteChannelIds,
	embedFixMode: settings.embedFixMode,
	embedFixChannelIds: settings.embedFixChannelIds,
	embedFixSites: settings.embedFixSites,
	embedFixSuppressOriginal: settings.embedFixSuppressOriginal,
	embedFixTranslateLang: settings.embedFixTranslateLang,
	countingEnabled: settings.countingEnabled,
	countingChannelId: settings.countingChannelId,
});

const SCOPE_OPTIONS: readonly SegmentedOption<"all" | "channels">[] = [
	{ value: "all", label: "모든 채널" },
	{ value: "channels", label: "특정 채널" },
];

const SCOPE_HINTS = { all: "어떤 텍스트 채널에서든 동작해요.", channels: "아래에서 선택한 채널에서만 동작해요." } as const;

const COUNTING_CHANNEL_ID = "chat-tools-counting-channel";
const COUNTING_CHANNEL_REQUIRED = "켜려면 카운팅할 채널을 골라 주세요.";

type SaveFields = (fields: Partial<GuildSettings>) => Promise<unknown>;
type CommitFields = (fields: Partial<ChatToolsForm>) => void;
type RestoreFields = (formFields: Partial<ChatToolsForm>, baselineFields: Partial<ChatToolsForm>) => void;
type ModeField = "emojiEnlargeMode" | "quoteMode" | "embedFixMode";
type IdsField = "emojiEnlargeChannelIds" | "quoteChannelIds" | "embedFixChannelIds";

function useModeToggle(
	modeField: ModeField,
	idsField: IdsField,
	label: string,
	particle: "을" | "를",
	draft: ChatToolsForm | null,
	baseline: ChatToolsForm | null,
	saving: boolean,
	commit: CommitFields,
	restore: RestoreFields,
	save: SaveFields,
) {
	const mode = draft?.[modeField] ?? "off";
	const restoredMode: ChatToolMode = (draft?.[idsField].length ?? 0) > 0 ? "channels" : "all";
	return useFieldToggle<Partial<ChatToolsForm>>({
		key: `chat-tools:${modeField}`,
		label,
		onCopy: `${label}${particle} 켰어요.`,
		offCopy: `${label}${particle} 껐어요.`,
		checked: mode !== "off",
		locked: saving,
		current: { [modeField]: mode },
		baseline: { [modeField]: baseline?.[modeField] ?? mode },
		fields: (next) => ({ [modeField]: next ? restoredMode : "off" }),
		commit,
		restore,
		save,
	});
}

interface ChatToolSectionProps {
	title: string;
	toggle: InstantToggleBinding;
	mode: ChatToolMode;
	channelIds: string[];
	onMode: (mode: ChatToolMode) => void;
	onChannelIds: (ids: string[]) => void;
	description: string;
	channels: DiscordChannelSummary[] | null;
	channelsError: ApiError | null;
	disabled: boolean;
	children?: React.ReactNode;
}

function ChatToolSection({ title, toggle, mode, channelIds, onMode, onChannelIds, description, channels, channelsError, disabled, children }: ChatToolSectionProps) {
	const scope = mode === "channels" ? "channels" : "all";
	return (
		<FeatureSection title={title} action={<InstantSwitch binding={toggle} aria-label={`${title} 켜기`} />}>
			<p className="text-sm text-muted-foreground">{description}</p>
			{mode !== "off" && (
				<>
					<Field label="동작 범위" description={SCOPE_HINTS[scope]}>
						<SegmentedControl label={`${title} 동작 범위`} value={scope} options={SCOPE_OPTIONS} onChange={onMode} disabled={disabled} />
					</Field>
					{mode === "channels" && (
						<div className="space-y-3">
							<Field label="동작 채널" description="선택한 텍스트 채널에서만 동작해요. 여러 개를 고를 수 있어요.">
								<ChannelSelect
									multiple
									channels={channels}
									types={CHANNEL_TYPE_GROUP.chat}
									searchPlaceholder="채널 검색..."
									placeholder="채널을 선택해 주세요"
									value={channelIds}
									onChange={onChannelIds}
									disabled={disabled}
								/>
							</Field>
							{!channelsError && channelIds.length === 0 && <WarningBox>선택된 채널이 0개면 이 기능이 동작하지 않아요. 최소 1개는 남겨 주세요.</WarningBox>}
						</div>
					)}
					{children}
				</>
			)}
		</FeatureSection>
	);
}

function ChatToolsSettingsPanel({ guildId }: { guildId: string }) {
	const panel = useSettingsPanel(guildId, toChatToolsForm, "채팅 유틸 설정을 저장했어요.");
	const { patch, saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
	const { settings, save } = useGuildSettings(guildId);
	const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);
	const listUnavailable = channels === null;

	const emojiToggle = useModeToggle("emojiEnlargeMode", "emojiEnlargeChannelIds", "이모지 확대", "를", draft, baseline, saving, commitExternal, restoreExternal, save);
	const quoteToggle = useModeToggle("quoteMode", "quoteChannelIds", "메시지 인용", "을", draft, baseline, saving, commitExternal, restoreExternal, save);
	const embedToggle = useModeToggle("embedFixMode", "embedFixChannelIds", "임베드 복구", "를", draft, baseline, saving, commitExternal, restoreExternal, save);

	const suppressOriginal = draft?.embedFixSuppressOriginal ?? false;
	const suppressToggle = useFieldToggle<Partial<ChatToolsForm>>({
		key: "chat-tools:suppressOriginal",
		label: "원본 임베드 숨기기",
		onCopy: "원본 임베드 숨기기를 켰어요.",
		offCopy: "원본 임베드 숨기기를 껐어요.",
		checked: suppressOriginal,
		locked: saving,
		current: { embedFixSuppressOriginal: suppressOriginal },
		baseline: { embedFixSuppressOriginal: baseline?.embedFixSuppressOriginal ?? suppressOriginal },
		fields: (next) => ({ embedFixSuppressOriginal: next }),
		commit: commitExternal,
		restore: restoreExternal,
		save,
	});

	const countingOn = draft?.countingEnabled ?? false;
	const countingPendingEnable = countingOn && !settings?.countingEnabled;
	const countingBlocked = Boolean(draft?.countingEnabled && !draft.countingChannelId) && !(settings?.countingEnabled && !settings.countingChannelId);

	const countingToggle = useFieldToggle<Partial<ChatToolsForm>>({
		key: "chat-tools:counting",
		label: "카운팅 채널",
		onCopy: "카운팅 채널을 켰어요.",
		offCopy: "카운팅 채널을 껐어요.",
		checked: countingOn,
		locked: saving,
		current: { countingEnabled: countingOn },
		baseline: { countingEnabled: baseline?.countingEnabled ?? countingOn },
		fields: (next) => ({ countingEnabled: next }),
		commit: commitExternal,
		restore: restoreExternal,
		save,
		missing: () => (settings?.countingChannelId ? null : COUNTING_CHANNEL_REQUIRED),
		onMissing: () => {
			patch({ countingEnabled: true });
			if (!draft?.countingChannelId) document.getElementById(COUNTING_CHANNEL_ID)?.focus();
		},
	});
	const countingBinding = {
		...countingToggle,
		onToggle: (next: boolean) => {
			if (!next && countingPendingEnable) {
				patch({ countingEnabled: false });
			} else {
				countingToggle.onToggle(next);
			}
		},
	};

	return (
		<SettingsPanel
			panel={panel}
			icon={<MessageSquare className="h-5 w-5" />}
			title="채팅 유틸"
			description="메시지에 자동으로 반응하는 편의 기능을 채널 단위로 관리해요."
			blockedReason={countingBlocked ? COUNTING_CHANNEL_REQUIRED : undefined}
			notice={
				<InfoBox>
					<p>디스코드에서 /설정 명령어의 채팅 유틸 페이지에서도 현재 채널의 기능을 켜고 끌 수 있어요.</p>
				</InfoBox>
			}
		>
			{(form) => {
				const toggleSite = (site: string) => {
					const selected = new Set<string>(form.embedFixSites);
					if (selected.has(site)) selected.delete(site);
					else selected.add(site);
					patch({ embedFixSites: SITE_TOGGLES.map((toggle) => toggle.value).filter((value) => selected.has(value)) });
				};

				return (
					<div className="flex flex-col gap-6">
						{channelsError && <ChannelListError error={channelsError} onRetry={reloadChannels} />}

						<ChatToolSection
							title="이모지 확대"
							toggle={emojiToggle}
							mode={form.emojiEnlargeMode}
							channelIds={form.emojiEnlargeChannelIds}
							onMode={(mode) => patch({ emojiEnlargeMode: mode })}
							onChannelIds={(ids) => patch({ emojiEnlargeChannelIds: ids })}
							description="커스텀 이모지만으로 보낸 메시지를 큰 이미지로 다시 보내줘요. 이모지 디테일을 자세히 볼 수 있어요."
							channels={channels}
							channelsError={channelsError}
							disabled={saving}
						/>

						<ChatToolSection
							title="메시지 인용"
							toggle={quoteToggle}
							mode={form.quoteMode}
							channelIds={form.quoteChannelIds}
							onMode={(mode) => patch({ quoteMode: mode })}
							onChannelIds={(ids) => patch({ quoteChannelIds: ids })}
							description="디스코드 메시지 링크를 보내면 내용을 카드로 인용해요. 같은 서버의 공개 채널만 인용하고, 비공개·연령 제한 채널은 건너뛰어요."
							channels={channels}
							channelsError={channelsError}
							disabled={saving}
						/>

						<ChatToolSection
							title="임베드 복구"
							toggle={embedToggle}
							mode={form.embedFixMode}
							channelIds={form.embedFixChannelIds}
							onMode={(mode) => patch({ embedFixMode: mode })}
							onChannelIds={(ids) => patch({ embedFixChannelIds: ids })}
							description="링크 미리보기가 깨지는 사이트를 고쳐서 다시 보내줘요."
							channels={channels}
							channelsError={channelsError}
							disabled={saving}
						>
							<Field label="복구할 사이트" description="링크를 고쳐서 다시 보낼 사이트를 골라요. 링크를 &lt; &gt;로 감싸면 건드리지 않아요.">
								<div role="group" aria-label="복구할 사이트" className="flex flex-wrap gap-2">
									{SITE_TOGGLES.map((toggle) => {
										const selected = form.embedFixSites.includes(toggle.value);
										return (
											<Button
												key={toggle.value}
												variant="state-toggle"
												size="sm"
												active={selected}
												aria-pressed={selected}
												disabled={saving}
												onClick={() => toggleSite(toggle.value)}
												className="pointer-coarse:min-h-11"
											>
												{toggle.label}
											</Button>
										);
									})}
								</div>
							</Field>
							{form.embedFixSites.length === 0 && <WarningBox>선택된 사이트가 없으면 임베드 복구가 동작하지 않아요. 최소 1개는 남겨 주세요.</WarningBox>}
							<SettingsToggleRow
								title="원본 임베드 숨기기"
								description="고친 임베드를 보여줄 때 원본 메시지의 미리보기를 숨겨요. 봇에게 메시지 관리 권한이 있어야 해요."
								control={<InstantSwitch binding={suppressToggle} aria-label="원본 임베드 숨기기" />}
							/>
						</ChatToolSection>

						<FeatureSection title="카운팅 채널" action={<InstantSwitch binding={countingBinding} aria-label="카운팅 채널 켜기" />}>
							<p className="text-sm text-muted-foreground">지정 채널에서 숫자를 순서대로 세요. 1부터 시작하고, 같은 사람이 연속으로 세거나 틀리면 1부터 다시 시작해요. 최고 기록은 남아요.</p>
							<Field
								htmlFor={COUNTING_CHANNEL_ID}
								label="카운팅할 채널"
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

						<FeatureAdvanced>
							<Field htmlFor="chat-tools-translate-lang" label="임베드 자동 번역" description="임베드 복구가 외국어 게시글을 선택한 언어로 번역해 함께 보여줘요.">
								<div className="max-w-xs">
									<Select
										value={form.embedFixTranslateLang}
										onValueChange={(value) => {
											if (value) patch({ embedFixTranslateLang: value as GuildSettings["embedFixTranslateLang"] });
										}}
										disabled={saving}
									>
										<SelectTrigger id="chat-tools-translate-lang" className="w-full">
											<SelectValue>{(value: string) => TRANSLATE_LANG_OPTIONS.find((opt) => opt.value === value)?.label ?? "번역 안 함"}</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{TRANSLATE_LANG_OPTIONS.map((option) => (
												<SelectItem key={option.value} value={option.value}>
													{option.label}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							</Field>
						</FeatureAdvanced>
					</div>
				);
			}}
		</SettingsPanel>
	);
}

export function ChatToolsSettings({ guildId }: { guildId: string }) {
	return <ChatToolsSettingsPanel guildId={guildId} />;
}
