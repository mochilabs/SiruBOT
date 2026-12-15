"use client";

import { type ChannelToggle, channelToggleColumns, readChannelToggle } from "@sirubot/utils/guildSettingsContract";

import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGuildSettings } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { ChannelToggleSummary, useChannelToggleControl } from "./channel-toggle-section";
import { FeatureAdvanced, FeatureSection, SettingsToggleRow } from "./feature-layout";
import { InstantSwitch } from "./instant-switch";
import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { InfoBox, WarningBox } from "./settings-shared";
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

const CHAT_TOOLS_NOTICE = (
	<InfoBox>
		<p>디스코드에서 /설정 명령어의 채팅 유틸 페이지에서도 현재 채널의 기능을 켜고 끌 수 있어요.</p>
	</InfoBox>
);

type ChatToolFeature = "emojiEnlarge" | "quote" | "embedFix" | "flight";

type ChatToolsForm = Pick<
	GuildSettings,
	| "emojiEnlargeEnabled"
	| "emojiEnlargeEnabledChannelIds"
	| "emojiEnlargeDisabledChannelIds"
	| "quoteEnabled"
	| "quoteEnabledChannelIds"
	| "quoteDisabledChannelIds"
	| "embedFixEnabled"
	| "embedFixEnabledChannelIds"
	| "embedFixDisabledChannelIds"
	| "flightEnabled"
	| "flightEnabledChannelIds"
	| "flightDisabledChannelIds"
	| "embedFixSites"
	| "embedFixSuppressOriginal"
	| "embedFixTranslateLang"
>;

const toChatToolsForm = (settings: GuildSettings): ChatToolsForm => ({
	...channelToggleColumns("emojiEnlarge", readChannelToggle(settings, "emojiEnlarge")),
	...channelToggleColumns("quote", readChannelToggle(settings, "quote")),
	...channelToggleColumns("embedFix", readChannelToggle(settings, "embedFix")),
	...channelToggleColumns("flight", readChannelToggle(settings, "flight")),
	embedFixSites: settings.embedFixSites,
	embedFixSuppressOriginal: settings.embedFixSuppressOriginal,
	embedFixTranslateLang: settings.embedFixTranslateLang,
});

const OFF_TOGGLE: ChannelToggle = { enabled: false, enabledChannelIds: [], disabledChannelIds: [] };

function readFormToggle(form: Partial<GuildSettings> | null | undefined, feature: ChatToolFeature): ChannelToggle {
	return form ? readChannelToggle(form as GuildSettings, feature) : OFF_TOGGLE;
}

function useChatToolToggle(
	guildId: string,
	feature: ChatToolFeature,
	label: string,
	panel: {
		form: ChatToolsForm | null;
		baseline: ChatToolsForm | null;
		saving: boolean;
		commitExternal: (fields: Partial<ChatToolsForm>) => void;
		restoreExternal: (formFields: Partial<ChatToolsForm>, baselineFields: Partial<ChatToolsForm>) => void;
	},
	save: (fields: Partial<GuildSettings>) => Promise<unknown>,
) {
	const current = readFormToggle(panel.form, feature);
	const columns = (toggle: ChannelToggle): Partial<ChatToolsForm> => channelToggleColumns(feature, toggle);

	return useChannelToggleControl({
		guildId,
		key: `chat-tools:${feature}`,
		label,
		current,
		baseline: panel.baseline ? readFormToggle(panel.baseline, feature) : current,
		locked: panel.saving,
		commit: (toggle) => panel.commitExternal(columns(toggle)),
		restore: (form, saved) => panel.restoreExternal(columns(form), columns(saved)),
		save: (toggle) => save(columns(toggle)),
	});
}

function DefaultToggleAction({
	label,
	control,
}: {
	label: string;
	control: ReturnType<typeof useChannelToggleControl>;
}) {
	return (
		<label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-muted-foreground">
			<span aria-hidden>{control.stateText}</span>
			<InstantSwitch binding={control.binding} aria-label={`${label} 서버 기본값`} />
		</label>
	);
}

function ChatToolsSettingsPanel({ guildId }: { guildId: string }) {
	const panel = useSettingsPanel(guildId, toChatToolsForm, "채팅 유틸 설정을 저장했어요.");
	const { patch, saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
	const { save } = useGuildSettings(guildId);

	const emojiEnlarge = useChatToolToggle(guildId, "emojiEnlarge", "이모지 확대", panel, save);
	const quote = useChatToolToggle(guildId, "quote", "메시지 인용", panel, save);
	const flight = useChatToolToggle(guildId, "flight", "항공편 조회", panel, save);
	const embedFix = useChatToolToggle(guildId, "embedFix", "임베드 복구", panel, save);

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

	return (
		<SettingsPanel
			panel={panel}
			title="채팅 유틸"
			description="이모지 확대, 메시지 인용, 항공편 조회, 임베드 복구를 한곳에서 관리해요."
			notice={CHAT_TOOLS_NOTICE}
		>
			{(form) => {
				const toggleSite = (site: string) => {
					const selected = new Set<string>(form.embedFixSites);
					if (selected.has(site)) selected.delete(site);
					else selected.add(site);
					patch({ embedFixSites: SITE_TOGGLES.map((item) => item.value).filter((value) => selected.has(value)) });
				};
				const translateLabel = TRANSLATE_LANG_OPTIONS.find((opt) => opt.value === form.embedFixTranslateLang)?.label ?? "번역 안 함";

				return (
					<div className="flex flex-col gap-6">
						<FeatureSection title="이모지 확대" action={<DefaultToggleAction label="이모지 확대" control={emojiEnlarge} />}>
							<p className="text-sm text-muted-foreground">커스텀 이모지만으로 보낸 메시지를 큰 이미지로 다시 보내줘요.</p>
							<ChannelToggleSummary {...emojiEnlarge.section} buttonVariant="ghost" />
						</FeatureSection>

						<FeatureSection title="메시지 인용" action={<DefaultToggleAction label="메시지 인용" control={quote} />}>
							<p className="text-sm text-muted-foreground">디스코드 메시지 링크를 보내면 내용을 카드로 인용해요.</p>
							<ChannelToggleSummary
								{...quote.section}
								note="같은 서버의 공개 채널만 인용하고, 비공개나 연령 제한 채널은 건너뛰어요."
								buttonVariant="ghost"
							/>
						</FeatureSection>

						<FeatureSection title="항공편 조회" action={<DefaultToggleAction label="항공편 조회" control={flight} />}>
							<p className="text-sm text-muted-foreground">채팅에 KE123, OZ 703 같은 항공편 코드가 있으면 ✈️ 반응을 달고, 누르면 운항 상태 카드를 보여줘요.</p>
							<ChannelToggleSummary
								{...flight.section}
								note="메시지마다 ✈️ 반응만 달고, 실제로 누군가 ✈️ 반응을 누를 때만 운항 정보를 조회해 답장해요."
								buttonVariant="ghost"
							/>
						</FeatureSection>

						<FeatureSection title="임베드 복구" action={<DefaultToggleAction label="임베드 복구" control={embedFix} />}>
							<p className="text-sm text-muted-foreground">링크 미리보기가 깨지는 사이트를 고쳐서 다시 보내줘요.</p>
							<ChannelToggleSummary {...embedFix.section} buttonVariant="ghost" />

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

						<FeatureAdvanced summary={`임베드 번역 · ${translateLabel}`}>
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

export function ChatToolsSettings({ guildId }: { guildId: string }) {
	return <ChatToolsSettingsPanel key={guildId} guildId={guildId} />;
}
