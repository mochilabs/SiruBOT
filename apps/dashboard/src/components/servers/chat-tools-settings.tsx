"use client";

import { useState } from "react";
import { type ChannelToggle, channelToggleColumns, readChannelToggle } from "@sirubot/utils/guildSettingsContract";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { SegmentedControl, type SegmentedOption } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import type { ApiError } from "@/lib/api-error";
import { type ChannelScope, channelScopeView, toggleForChannels, toggleForScope, toggleForSwitch } from "@/lib/channel-toggle-scope";
import type { DiscordChannelSummary } from "@/types/discord";
import type { GuildSettings } from "@/types/settings";

import { FeatureAdvanced, FeatureSection, SettingsToggleRow } from "./feature-layout";
import { InstantSwitch } from "./instant-switch";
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

const SCOPE_OPTIONS: readonly SegmentedOption<"all" | "channels">[] = [
	{ value: "all", label: "모든 채널" },
	{ value: "channels", label: "특정 채널" },
];

const SCOPE_HINTS = {
	all: "어떤 텍스트 채널에서든 동작해요.",
	channels: "아래에서 선택한 채널에서만 동작해요.",
} as const;

const CHAT_TOOLS_NOTICE = (
	<InfoBox>
		<p>디스코드에서 /설정 명령어의 채팅 유틸 페이지에서도 현재 채널의 기능을 켜고 끌 수 있어요.</p>
	</InfoBox>
);

type EmojiEnlargeForm = Pick<GuildSettings, "emojiEnlargeEnabled" | "emojiEnlargeEnabledChannelIds" | "emojiEnlargeDisabledChannelIds">;

type QuoteForm = Pick<GuildSettings, "quoteEnabled" | "quoteEnabledChannelIds" | "quoteDisabledChannelIds">;

interface EmbedFixForm extends Pick<GuildSettings, "embedFixEnabled" | "embedFixEnabledChannelIds" | "embedFixDisabledChannelIds"> {
	embedFixSites: GuildSettings["embedFixSites"];
	embedFixSuppressOriginal: boolean;
	embedFixTranslateLang: GuildSettings["embedFixTranslateLang"];
}

const toEmojiEnlargeForm = (settings: GuildSettings): EmojiEnlargeForm => channelToggleColumns("emojiEnlarge", readChannelToggle(settings, "emojiEnlarge"));

const toQuoteForm = (settings: GuildSettings): QuoteForm => channelToggleColumns("quote", readChannelToggle(settings, "quote"));

const toEmbedFixForm = (settings: GuildSettings): EmbedFixForm => ({
	...channelToggleColumns("embedFix", readChannelToggle(settings, "embedFix")),
	embedFixSites: settings.embedFixSites,
	embedFixSuppressOriginal: settings.embedFixSuppressOriginal,
	embedFixTranslateLang: settings.embedFixTranslateLang,
});

type ChatToolFeature = "emojiEnlarge" | "quote" | "embedFix";

const OFF_TOGGLE: ChannelToggle = { enabled: false, enabledChannelIds: [], disabledChannelIds: [] };

function readFormToggle(form: Partial<GuildSettings> | null | undefined, feature: ChatToolFeature): ChannelToggle {
	return form ? readChannelToggle(form as GuildSettings, feature) : OFF_TOGGLE;
}

function useChatToolScope<F extends Partial<GuildSettings>>({
	guildId,
	feature,
	label,
	particle,
	map,
	savedMessage,
}: {
	guildId: string;
	feature: ChatToolFeature;
	label: string;
	particle: "을" | "를";
	map: (settings: GuildSettings) => F;
	savedMessage: string;
}) {
	const panel = useSettingsPanel(guildId, map, savedMessage);
	const { patch, saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
	const { save } = useGuildSettings(guildId);
	const [preferredScope, setPreferredScope] = useState<ChannelScope | null>(null);
	// Channels picked earlier, so switching off and back on (or all → channels) can bring them back.
	const [rememberedIds, setRememberedIds] = useState<string[]>([]);

	const current = readFormToggle(draft, feature);
	const view = channelScopeView(current, preferredScope, rememberedIds);
	const restoreIds = current.enabledChannelIds.length > 0 ? current.enabledChannelIds : rememberedIds;
	const columns = (toggle: ChannelToggle) => channelToggleColumns(feature, toggle) as Partial<F>;

	const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, view.scope === "channels");

	const toggle = useFieldToggle<Partial<F>>({
		key: `chat-tools:${feature}`,
		label,
		onCopy: `${label}${particle} 켰어요.`,
		offCopy: `${label}${particle} 껐어요.`,
		checked: view.active,
		locked: saving,
		current: columns(current),
		baseline: columns(baseline ? readFormToggle(baseline, feature) : current),
		fields: (next) => {
			if (!next && current.enabledChannelIds.length > 0) setRememberedIds(current.enabledChannelIds);
			return columns(toggleForSwitch(current, next, view.scope, restoreIds));
		},
		commit: commitExternal,
		restore: restoreExternal,
		save,
	});

	const onScope = (nextScope: ChannelScope) => {
		setPreferredScope(nextScope);
		if (!view.active) return;
		if (current.enabledChannelIds.length > 0) setRememberedIds(current.enabledChannelIds);
		patch(columns(toggleForScope(current, nextScope, restoreIds)));
	};

	// While the feature is off, picks are only remembered: switching on applies them.
	const onChannelIds = (ids: string[]) => {
		setPreferredScope("channels");
		setRememberedIds(ids);
		if (view.active) patch(columns(toggleForChannels(ids)));
	};

	return { panel, save, view, channels, channelsError, reloadChannels, toggle, onScope, onChannelIds };
}

interface ChatToolScopeSectionProps {
	title: string;
	scope: "all" | "channels";
	channelIds: string[];
	onScope: (scope: "all" | "channels") => void;
	onChannelIds: (ids: string[]) => void;
	channels: DiscordChannelSummary[] | null;
	channelsError: ApiError | null;
	onRetryChannels: () => void;
	disabled: boolean;
	note?: string;
	excludedCount: number;
	pendingChannels: boolean;
}

function ChatToolScopeSection({
	title,
	scope,
	excludedCount,
	pendingChannels,
	channelIds,
	onScope,
	onChannelIds,
	channels,
	channelsError,
	onRetryChannels,
	disabled,
	note,
}: ChatToolScopeSectionProps) {
	return (
		<FeatureSection title="채널">
			{note && <p className="text-sm text-muted-foreground">{note}</p>}
			<Field label="동작 범위" description={SCOPE_HINTS[scope]}>
				<SegmentedControl label={`${title} 동작 범위`} value={scope} options={SCOPE_OPTIONS} onChange={onScope} disabled={disabled} />
			</Field>
			{scope === "all" && excludedCount > 0 && (
				<p className="text-sm text-muted-foreground">디스코드에서 따로 끈 채널 {excludedCount}개는 계속 꺼져 있어요.</p>
			)}
			{scope === "channels" && (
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
					{channelsError && <ChannelListError error={channelsError} onRetry={onRetryChannels} />}
					{!channelsError && pendingChannels && <p className="text-sm text-muted-foreground">채널을 고르기 전까지는 지금처럼 모든 채널에서 동작해요.</p>}
					{!channelsError && !pendingChannels && channelIds.length === 0 && (
						<WarningBox>선택된 채널이 0개면 이 기능이 동작하지 않아요. 최소 1개는 남겨 주세요.</WarningBox>
					)}
				</div>
			)}
		</FeatureSection>
	);
}

interface SimpleChatToolProps<F extends Partial<GuildSettings>> {
	guildId: string;
	feature: ChatToolFeature;
	map: (settings: GuildSettings) => F;
	title: string;
	particle: "을" | "를";
	description: string;
	savedMessage: string;
	note?: string;
}

function SimpleChatToolScreen<F extends Partial<GuildSettings>>({
	guildId,
	feature,
	map,
	title,
	particle,
	description,
	savedMessage,
	note,
}: SimpleChatToolProps<F>) {
	const { panel, view, channels, channelsError, reloadChannels, toggle, onScope, onChannelIds } = useChatToolScope({
		guildId,
		feature,
		label: title,
		particle,
		map,
		savedMessage,
	});

	return (
		<SettingsPanel
			panel={panel}
			title={title}
			description={description}
			toggle={toggle}
			enabled={view.active}
			notice={CHAT_TOOLS_NOTICE}
		>
			{() => (
				<div className="flex flex-col gap-6">
					<ChatToolScopeSection
						title={title}
						scope={view.scope}
						excludedCount={view.excludedCount}
						pendingChannels={view.pendingChannels}
						channelIds={view.channelIds}
						onScope={onScope}
						onChannelIds={onChannelIds}
						channels={channels}
						channelsError={channelsError}
						onRetryChannels={reloadChannels}
						disabled={panel.saving}
						note={note}
					/>
				</div>
			)}
		</SettingsPanel>
	);
}

export function EmojiEnlargeSettings({ guildId }: { guildId: string }) {
	return (
		<SimpleChatToolScreen
			guildId={guildId}
			feature="emojiEnlarge"
			map={toEmojiEnlargeForm}
			title="이모지 확대"
			particle="를"
			description="커스텀 이모지만으로 보낸 메시지를 큰 이미지로 다시 보내줘요."
			savedMessage="이모지 확대 설정을 저장했어요."
		/>
	);
}

export function QuoteSettings({ guildId }: { guildId: string }) {
	return (
		<SimpleChatToolScreen
			guildId={guildId}
			feature="quote"
			map={toQuoteForm}
			title="메시지 인용"
			particle="을"
			description="디스코드 메시지 링크를 보내면 내용을 카드로 인용해요."
			savedMessage="메시지 인용 설정을 저장했어요."
			note="같은 서버의 공개 채널만 인용하고, 비공개나 연령 제한 채널은 건너뛰어요."
		/>
	);
}

export function EmbedFixSettings({ guildId }: { guildId: string }) {
	const { panel, save, view, channels, channelsError, reloadChannels, toggle, onScope, onChannelIds } = useChatToolScope({
		guildId,
		feature: "embedFix",
		label: "임베드 복구",
		particle: "를",
		map: toEmbedFixForm,
		savedMessage: "임베드 복구 설정을 저장했어요.",
	});
	const { patch, saving, commitExternal, restoreExternal, form: draft, baseline } = panel;

	const suppressOriginal = draft?.embedFixSuppressOriginal ?? false;
	const suppressToggle = useFieldToggle<Partial<EmbedFixForm>>({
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

	return (
		<SettingsPanel
			panel={panel}
			title="임베드 복구"
			description="링크 미리보기가 깨지는 사이트를 고쳐서 다시 보내줘요."
			toggle={toggle}
			enabled={view.active}
			notice={CHAT_TOOLS_NOTICE}
		>
			{(form) => {
				const toggleSite = (site: string) => {
					const selected = new Set<string>(form.embedFixSites);
					if (selected.has(site)) selected.delete(site);
					else selected.add(site);
					patch({ embedFixSites: SITE_TOGGLES.map((item) => item.value).filter((value) => selected.has(value)) });
				};

				return (
					<div className="flex flex-col gap-6">
						<ChatToolScopeSection
							title="임베드 복구"
							scope={view.scope}
							excludedCount={view.excludedCount}
							pendingChannels={view.pendingChannels}
							channelIds={view.channelIds}
							onScope={onScope}
							onChannelIds={onChannelIds}
							channels={channels}
							channelsError={channelsError}
							onRetryChannels={reloadChannels}
							disabled={saving}
						/>

						<FeatureSection title="사이트">
							<Field label="복구할 사이트" description="링크를 고쳐서 다시 보낼 사이트를 골라요. 링크를 &lt; &gt;로 감싸면 건드리지 않아요.">
								<div role="group" aria-label="복구할 사이트" className="flex flex-wrap gap-2">
									{SITE_TOGGLES.map((item) => {
										const selected = form.embedFixSites.includes(item.value);
										return (
											<Button
												key={item.value}
												variant="state-toggle"
												size="sm"
												active={selected}
												aria-pressed={selected}
												disabled={saving}
												onClick={() => toggleSite(item.value)}
												className="pointer-coarse:min-h-11"
											>
												{item.label}
											</Button>
										);
									})}
								</div>
							</Field>
							{form.embedFixSites.length === 0 && (
								<WarningBox>선택된 사이트가 없으면 임베드 복구가 동작하지 않아요. 최소 1개는 남겨 주세요.</WarningBox>
							)}
							<SettingsToggleRow
								title="원본 임베드 숨기기"
								description="고친 임베드를 보여줄 때 원본 메시지의 미리보기를 숨겨요. 봇에게 메시지 관리 권한이 있어야 해요."
								control={<InstantSwitch binding={suppressToggle} aria-label="원본 임베드 숨기기" />}
							/>
						</FeatureSection>

						<FeatureAdvanced>
							<Field htmlFor="embed-fix-translate-lang" label="임베드 자동 번역" description="임베드 복구가 외국어 게시글을 선택한 언어로 번역해 함께 보여줘요.">
								<div className="max-w-xs">
									<Select
										value={form.embedFixTranslateLang}
										onValueChange={(value) => {
											if (value) patch({ embedFixTranslateLang: value as GuildSettings["embedFixTranslateLang"] });
										}}
										disabled={saving}
									>
										<SelectTrigger id="embed-fix-translate-lang" className="w-full">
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
