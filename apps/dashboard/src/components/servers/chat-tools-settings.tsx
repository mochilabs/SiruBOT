"use client";

import { type ChannelToggle, channelToggleColumns, isChannelToggleActiveAnywhere, readChannelToggle } from "@sirubot/utils/guildSettingsContract";

import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGuildSettings } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { ChannelToggleSection, useChannelToggleControl } from "./channel-toggle-section";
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
		<p>Discord의 /설정 명령어에 있는 채팅 유틸 페이지에서도 현재 채널의 기능을 켜고 끌 수 있어요.</p>
	</InfoBox>
);

type EmojiEnlargeForm = Pick<GuildSettings, "emojiEnlargeEnabled" | "emojiEnlargeEnabledChannelIds" | "emojiEnlargeDisabledChannelIds">;

type QuoteForm = Pick<GuildSettings, "quoteEnabled" | "quoteEnabledChannelIds" | "quoteDisabledChannelIds">;

type FlightForm = Pick<GuildSettings, "flightEnabled" | "flightEnabledChannelIds" | "flightDisabledChannelIds">;

interface EmbedFixForm extends Pick<GuildSettings, "embedFixEnabled" | "embedFixEnabledChannelIds" | "embedFixDisabledChannelIds"> {
	embedFixSites: GuildSettings["embedFixSites"];
	embedFixSuppressOriginal: boolean;
	embedFixTranslateLang: GuildSettings["embedFixTranslateLang"];
}

const toEmojiEnlargeForm = (settings: GuildSettings): EmojiEnlargeForm => channelToggleColumns("emojiEnlarge", readChannelToggle(settings, "emojiEnlarge"));

const toQuoteForm = (settings: GuildSettings): QuoteForm => channelToggleColumns("quote", readChannelToggle(settings, "quote"));

const toFlightForm = (settings: GuildSettings): FlightForm => channelToggleColumns("flight", readChannelToggle(settings, "flight"));

const toEmbedFixForm = (settings: GuildSettings): EmbedFixForm => ({
	...channelToggleColumns("embedFix", readChannelToggle(settings, "embedFix")),
	embedFixSites: settings.embedFixSites,
	embedFixSuppressOriginal: settings.embedFixSuppressOriginal,
	embedFixTranslateLang: settings.embedFixTranslateLang,
});

type ChatToolFeature = "emojiEnlarge" | "quote" | "embedFix" | "flight";

const OFF_TOGGLE: ChannelToggle = { enabled: false, enabledChannelIds: [], disabledChannelIds: [] };

function readFormToggle(form: Partial<GuildSettings> | null | undefined, feature: ChatToolFeature): ChannelToggle {
	return form ? readChannelToggle(form as GuildSettings, feature) : OFF_TOGGLE;
}

const OFF_NOTICE = "어느 채널에서도 동작하지 않아요. 기본값을 켜거나 채널별 기능에서 켤 채널을 골라 주세요.";

function useChatToolControl<F extends Partial<GuildSettings>>({
	guildId,
	feature,
	label,
	map,
	savedMessage,
}: {
	guildId: string;
	feature: ChatToolFeature;
	label: string;
	map: (settings: GuildSettings) => F;
	savedMessage: string;
}) {
	const panel = useSettingsPanel(guildId, map, savedMessage);
	const { saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
	const { save } = useGuildSettings(guildId);
	const columns = (toggle: ChannelToggle) => channelToggleColumns(feature, toggle) as Partial<F>;

	const current = readFormToggle(draft, feature);
	const control = useChannelToggleControl({
		guildId,
		key: `chat-tools:${feature}`,
		label,
		current,
		baseline: baseline ? readFormToggle(baseline, feature) : current,
		locked: saving,
		commit: (toggle) => commitExternal(columns(toggle)),
		restore: (form, saved) => restoreExternal(columns(form), columns(saved)),
		save: (toggle) => save(columns(toggle)),
	});

	return { panel, save, control, active: isChannelToggleActiveAnywhere(current) };
}

interface SimpleChatToolProps<F extends Partial<GuildSettings>> {
	guildId: string;
	feature: ChatToolFeature;
	map: (settings: GuildSettings) => F;
	title: string;
	savedMessage: string;
	note?: string;
}

function SimpleChatToolScreen<F extends Partial<GuildSettings>>({
	guildId,
	feature,
	map,
	title,
	savedMessage,
	note,
}: SimpleChatToolProps<F>) {
	const { panel, control, active } = useChatToolControl({ guildId, feature, label: title, map, savedMessage });

	return (
		<SettingsPanel
			panel={panel}
			title={title}
			toggle={control.binding}
			toggleLabel={`${title} 서버 기본값`}
			toggleState={control.stateText}
			enabled={active}
			offNotice={OFF_NOTICE}
			notice={CHAT_TOOLS_NOTICE}
		>
			{() => (
				<div className="flex flex-col gap-6">
					<ChannelToggleSection {...control.section} note={note} />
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
			savedMessage="메시지 인용 설정을 저장했어요."
			note="같은 서버의 공개 채널만 인용해요. 비공개나 연령 제한 채널은 건너뛰어요."
		/>
	);
}

export function FlightSettings({ guildId }: { guildId: string }) {
	return (
		<SimpleChatToolScreen
			guildId={guildId}
			feature="flight"
			map={toFlightForm}
			title="항공편 조회"
			savedMessage="항공편 조회 설정을 저장했어요."
			note="메시지마다 ✈️ 반응만 달고, 누군가 ✈️ 반응을 누를 때만 운항 정보를 조회해 답장해요."
		/>
	);
}

export function EmbedFixSettings({ guildId }: { guildId: string }) {
	const { panel, save, control, active } = useChatToolControl({
		guildId,
		feature: "embedFix",
		label: "임베드 복구",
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
			toggle={control.binding}
			toggleLabel="임베드 복구 서버 기본값"
			toggleState={control.stateText}
			enabled={active}
			offNotice={OFF_NOTICE}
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
						<ChannelToggleSection {...control.section} />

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
