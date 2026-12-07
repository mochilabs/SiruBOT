"use client";

import { useEffect, useRef, useState } from "react";
import {
	STARBOARD_DEFAULT_EMOJI,
	STARBOARD_IGNORED_CHANNELS_MAX,
	STARBOARD_THRESHOLD_MAX,
	STARBOARD_THRESHOLD_MIN,
	type StarboardSettings,
} from "@sirubot/utils/starboard";
import { Star } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { Slider } from "@/components/ui/slider";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useResourceForm } from "@/hooks/use-resource-form";
import { toApiError, toError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, useGuildResource } from "@/lib/swr";

import { FeatureSection, SettingsToggleRow } from "./feature-layout";
import { InstantSwitch, type InstantToggleBinding, useInstantToggle } from "./instant-switch";
import { SettingsPanel } from "./settings-panel";
import { ChannelListError, InfoBox, WarningBox } from "./settings-shared";

const starboardFetcher = createApiFetcher<StarboardSettings>("스타보드 설정을 불러오지 못했어요.", { sessionRetry: true });

const identity = (settings: StarboardSettings): StarboardSettings => settings;

const CHANNEL_FIELD_ID = "starboard-channel";
const PENDING_REASON = "켜려면 스타보드 채널을 골라 주세요.";

async function putStarboard(url: string, body: Partial<StarboardSettings>, onUnauthorized: () => void): Promise<StarboardSettings> {
	const res = await fetch(url, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) {
		const apiError = await toApiError(res, "스타보드 설정을 저장하지 못했어요.");
		if (apiError.status === 401) onUnauthorized();
		throw apiError;
	}
	return (await res.json()) as StarboardSettings;
}

export function StarboardSettings({ guildId }: { guildId: string }) {
	const { data, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<StarboardSettings>(guildId, "/starboard", { fetcher: starboardFetcher });
	const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);

	const { form, baseline, dirty, saving, patch, commitExternal, restoreExternal, submit } = useResourceForm<StarboardSettings, StarboardSettings>({
		data,
		map: identity,
		save: async (draft) => {
			const saved = await putStarboard(guildUrl, draft, redirectToLogin);
			await mutate(saved, { revalidate: false });
			return saved;
		},
	});
	const [pendingOn, setPendingOn] = useState(false);
	const previousChannelRef = useRef<string | null>(null);
	const channelRollbackRef = useRef<{ form: string | null; baseline: string | null }>({ form: null, baseline: null });
	const excludeSelfRollbackRef = useRef<{ form: boolean; baseline: boolean }>({ form: false, baseline: false });
	const excludeNsfwRollbackRef = useRef<{ form: boolean; baseline: boolean }>({ form: false, baseline: false });

	const hasChannel = Boolean(form?.channelId);
	const effectivePendingOn = pendingOn && (dirty || !hasChannel);
	const waitingForChannel = effectivePendingOn && !hasChannel;

	useEffect(() => {
		if (pendingOn && !dirty && hasChannel) setPendingOn(false);
	}, [pendingOn, dirty, hasChannel]);

	useEffect(() => {
		if (waitingForChannel) document.getElementById(CHANNEL_FIELD_ID)?.focus();
	}, [waitingForChannel]);

	const channelToggle = useInstantToggle<StarboardSettings>({
		key: "starboard",
		label: "스타보드",
		checked: hasChannel,
		locked: saving,
		onCopy: "스타보드를 켰어요.",
		offCopy: "스타보드를 껐어요.",
		missing: () => (hasChannel ? null : PENDING_REASON),
		onMissing: () => setPendingOn(true),
		onOptimistic: (next) => {
			channelRollbackRef.current = { form: form?.channelId ?? null, baseline: baseline?.channelId ?? null };
			if (!next) previousChannelRef.current = data?.channelId ?? form?.channelId ?? null;
			commitExternal({ channelId: next ? previousChannelRef.current : null });
		},
		write: (next) => putStarboard(guildUrl, { channelId: next ? previousChannelRef.current : null }, redirectToLogin),
		onCommitted: (_next, saved) => {
			setPendingOn(false);
			void mutate(saved, { revalidate: false });
		},
		onRollback: () => restoreExternal({ channelId: channelRollbackRef.current.form }, { channelId: channelRollbackRef.current.baseline }),
	});

	const toggle: InstantToggleBinding = {
		...channelToggle,
		checked: hasChannel || effectivePendingOn,
		onToggle: (next) => {
			if (next) {
				channelToggle.onToggle(true);
				return;
			}
			setPendingOn(false);
			if (data?.channelId) channelToggle.onToggle(false);
			else if (hasChannel) patch({ channelId: null });
		},
	};

	const excludeSelfToggle = useInstantToggle<StarboardSettings>({
		key: "starboard:excludeSelf",
		label: "본인 반응 제외",
		checked: form?.excludeSelf ?? false,
		locked: saving,
		onCopy: "본인 반응 제외를 켰어요.",
		offCopy: "본인 반응 제외를 껐어요.",
		onOptimistic: (next) => {
			excludeSelfRollbackRef.current = { form: form?.excludeSelf ?? false, baseline: baseline?.excludeSelf ?? false };
			commitExternal({ excludeSelf: next });
		},
		write: (next) => putStarboard(guildUrl, { excludeSelf: next }, redirectToLogin),
		onCommitted: (_next, saved) => void mutate(saved, { revalidate: false }),
		onRollback: () => restoreExternal({ excludeSelf: excludeSelfRollbackRef.current.form }, { excludeSelf: excludeSelfRollbackRef.current.baseline }),
	});

	const excludeNsfwToggle = useInstantToggle<StarboardSettings>({
		key: "starboard:excludeNsfw",
		label: "NSFW 채널 제외",
		checked: form?.excludeNsfw ?? false,
		locked: saving,
		onCopy: "NSFW 채널 제외를 켰어요.",
		offCopy: "NSFW 채널 제외를 껐어요.",
		onOptimistic: (next) => {
			excludeNsfwRollbackRef.current = { form: form?.excludeNsfw ?? false, baseline: baseline?.excludeNsfw ?? false };
			commitExternal({ excludeNsfw: next });
		},
		write: (next) => putStarboard(guildUrl, { excludeNsfw: next }, redirectToLogin),
		onCommitted: (_next, saved) => void mutate(saved, { revalidate: false }),
		onRollback: () => restoreExternal({ excludeNsfw: excludeNsfwRollbackRef.current.form }, { excludeNsfw: excludeNsfwRollbackRef.current.baseline }),
	});

	const handleSave = async (): Promise<boolean> => {
		if (waitingForChannel) return false;
		return submit().then(
			() => {
				setPendingOn(false);
				notifySaved("스타보드 설정을 저장했어요.");
				return true;
			},
			(err: unknown) => {
				notifyApiError(err, "저장에 실패했어요.");
				return false;
			},
		);
	};

	const panel = {
		form,
		isLoading,
		error: error ? toError(error, "스타보드 설정을 불러오지 못했어요.") : null,
		dirty: dirty || effectivePendingOn,
		saving,
		handleSave,
		reload: () => void mutate(),
	};

	return (
		<SettingsPanel
			panel={panel}
			icon={<Star className="h-5 w-5" />}
			title="스타보드"
			description="반응이 많이 달린 메시지를 스타보드 채널에 모아 보여줘요."
			toggle={toggle}
			enabled={hasChannel || effectivePendingOn}
			offNotice="꺼져 있어요. 스타보드 채널을 고르고 저장하면 켜져요."
			blockedReason={waitingForChannel ? PENDING_REASON : undefined}
			notice={
				<InfoBox>
					<p>봇에게 스타보드 채널의 읽기와 보내기 권한이 필요해요.</p>
				</InfoBox>
			}
		>
			{(current) => (
				<div className="flex flex-col gap-6">
					<FeatureSection title="기본">
						<Field htmlFor={CHANNEL_FIELD_ID} label="스타보드 채널" description="글이 올라갈 채널이에요." error={waitingForChannel ? "스타보드 채널을 골라 주세요." : undefined}>
							{channelsError ? (
								<ChannelListError error={channelsError} onRetry={reloadChannels} />
							) : (
								<ChannelSelect
									id={CHANNEL_FIELD_ID}
									channels={channels}
									value={current.channelId ?? ""}
									onChange={(value) => patch({ channelId: value || null })}
									types={CHANNEL_TYPE_GROUP.chat}
									noneLabel="채널 선택 안 함"
									disabled={saving}
									placeholder="채널을 선택해 주세요"
								/>
							)}
						</Field>

						<Field
							label="이모지"
							description={`이 이모지가 달린 수를 세요. 서버 커스텀 이모지는 <:이름:ID> 형식으로 붙여넣어 쓸 수 있어요. 기본은 ${STARBOARD_DEFAULT_EMOJI}예요.`}
						>
							<EmojiPicker value={current.emoji} onChange={(emoji) => patch({ emoji: emoji ?? STARBOARD_DEFAULT_EMOJI })} required disabled={saving} />
						</Field>

						<Field label="기준 수" description="이 수 이상 달리면 스타보드에 올려요.">
							<Slider
								hideLabel
								label="스타보드 기준 수"
								value={current.threshold}
								onChange={(value) => patch({ threshold: value })}
								min={STARBOARD_THRESHOLD_MIN}
								max={STARBOARD_THRESHOLD_MAX}
								step={1}
								formatValue={(value) => `${value}개`}
								disabled={saving}
							/>
						</Field>
					</FeatureSection>

					<FeatureSection title="제외 규칙">
						<SettingsToggleRow
							title="본인 반응 제외"
							description="글쓴이가 자기 메시지에 단 반응은 세지 않아요."
							control={<InstantSwitch binding={excludeSelfToggle} aria-label="본인 반응 제외" />}
						/>
						<SettingsToggleRow
							title="NSFW 채널 제외"
							description="연령 제한 채널의 메시지는 올리지 않아요."
							control={<InstantSwitch binding={excludeNsfwToggle} aria-label="NSFW 채널 제외" />}
						/>
						<Field label="무시할 채널" description={`선택한 채널의 메시지는 스타보드 대상이 아니에요. 최대 ${STARBOARD_IGNORED_CHANNELS_MAX}개까지 고를 수 있어요.`}>
							{channelsError ? (
								<ChannelListError error={channelsError} onRetry={reloadChannels} />
							) : (
								<ChannelSelect
									multiple
									channels={channels}
									types={CHANNEL_TYPE_GROUP.chat}
									searchPlaceholder="채널 검색..."
									placeholder="채널을 선택해 주세요"
									value={current.ignoredChannelIds}
									onChange={(ids) => patch({ ignoredChannelIds: ids.slice(0, STARBOARD_IGNORED_CHANNELS_MAX) })}
									disabled={saving}
								/>
							)}
						</Field>
						{current.ignoredChannelIds.length >= STARBOARD_IGNORED_CHANNELS_MAX && <WarningBox>무시할 채널은 최대 {STARBOARD_IGNORED_CHANNELS_MAX}개예요.</WarningBox>}
					</FeatureSection>
				</div>
			)}
		</SettingsPanel>
	);
}
