"use client";

import { useRef, useState } from "react";
import {
	SECURITY_MESSAGE_KEYS,
	type SecurityPatch,
	type SecuritySettings as Settings,
	type SecurityStatus,
	SPAM_ACTION_OPTIONS,
	SPAM_LEVEL_OPTIONS,
	type SpamAction,
	type SpamLevel,
	TRAP_ACTION_OPTIONS,
	type TrapAction,
} from "@sirubot/utils/security";
import { ExternalLink } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { Field } from "@/components/primitives/field";
import { SegmentedControl } from "@/components/primitives/segmented-control";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { useGuildChannels } from "@/hooks/use-guild-settings";
import { useResourceForm } from "@/hooks/use-resource-form";
import { toApiError, toError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

import { FeatureSection, SettingsToggleRow } from "./feature-layout";
import { InstantSwitch, useInstantToggle } from "./instant-switch";
import { SecurityMessageEditor, type SecurityMessageForm } from "./security-message-editor";
import { SettingsPanel } from "./settings-panel";
import { ChannelListError, InfoBox, WarningBox } from "./settings-shared";

const settingsFetcher = createApiFetcher<Settings>("보안 설정을 불러오지 못했어요.", { sessionRetry: true });
const statusFetcher = createApiFetcher<SecurityStatus>("봇 권한을 확인하지 못했어요.");

type Form = Pick<Settings, "alertChannelId" | "spamLevel" | "spamAction" | "inviteFilter" | "trapAction"> & SecurityMessageForm;
type TrapRequest = { op: "create" | "repost" | "off" } | { op: "use"; channelId: string };

const toForm = (settings: Settings): Form => ({
	alertChannelId: settings.alertChannelId,
	spamLevel: settings.spamLevel,
	spamAction: settings.spamAction,
	inviteFilter: settings.inviteFilter,
	trapAction: settings.trapAction,
	...(Object.fromEntries(SECURITY_MESSAGE_KEYS.map((key) => [key, settings.messages[key] ?? null])) as SecurityMessageForm),
});

/** Only what changed, so two people editing different parts do not undo each other. */
function toPatch(form: Form, baseline: Form): SecurityPatch {
	const patch: SecurityPatch = {};
	if (form.alertChannelId !== baseline.alertChannelId) patch.alertChannelId = form.alertChannelId;
	if (form.spamLevel !== baseline.spamLevel) patch.spamLevel = form.spamLevel;
	if (form.spamAction !== baseline.spamAction) patch.spamAction = form.spamAction;
	if (form.trapAction !== baseline.trapAction) patch.trapAction = form.trapAction;
	const changed = SECURITY_MESSAGE_KEYS.filter((key) => form[key] !== baseline[key]);
	if (changed.length > 0) patch.messages = Object.fromEntries(changed.map((key) => [key, form[key]]));
	return patch;
}

async function send<T>(url: string, method: "PUT" | "POST", body: unknown, fallback: string, onUnauthorized: () => void): Promise<T> {
	const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	if (!res.ok) {
		const apiError = await toApiError(res, fallback);
		if (apiError.status === 401) onUnauthorized();
		throw apiError;
	}
	return (await res.json()) as T;
}

const describe = (options: readonly { value: string; description: string }[], value: string) => options.find((option) => option.value === value)?.description;

function PermissionNotice({ status }: { status: SecurityStatus | undefined }) {
	if (!status || status.missingPermissions.length === 0) return null;
	return (
		<WarningBox>
			<p>시루봇에게 권한이 더 필요해요. 권한이 없으면 걸린 계정을 막지 못해요.</p>
			<p className="font-semibold">{status.missingPermissions.join(", ")}</p>
			{status.permissionUrl && (
				<a href={status.permissionUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "secondary", size: "sm", className: "mt-1 pointer-coarse:min-h-11" })}>
					<ExternalLink size={14} aria-hidden /> 권한 추가하기
				</a>
			)}
		</WarningBox>
	);
}

const TRAP_DONE: Record<TrapRequest["op"], string> = {
	create: "함정 채널을 만들었어요.",
	use: "허니팟을 켰어요.",
	repost: "경고를 새로 올렸어요.",
	off: "허니팟을 껐어요.",
};

export function SecuritySettings({ guildId }: { guildId: string }) {
	const { data, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<Settings>(guildId, "/security", { fetcher: settingsFetcher });
	const { data: status, mutate: reloadStatus } = useGuildResource<SecurityStatus>(guildId, "/security/status", { fetcher: statusFetcher });
	const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);
	const [busy, setBusy] = useState(false);
	const [confirming, setConfirming] = useState<{ op: "off" } | { op: "use"; channelId: string } | null>(null);
	const inviteRollback = useRef({ form: false, baseline: false });

	const save = (patch: SecurityPatch) => send<Settings>(guildUrl, "PUT", patch, "보안 설정을 저장하지 못했어요.", redirectToLogin);
	const keep = async (saved: Settings) => {
		await mutate(saved, { revalidate: false });
		void reloadStatus();
	};

	const { form, baseline, dirty, saving, patch, commitExternal, restoreExternal, submit } = useResourceForm<Form, Settings, SecurityPatch>({
		data,
		map: toForm,
		toPayload: toPatch,
		save: async (payload) => {
			const saved = await save(payload);
			await keep(saved);
			return saved;
		},
	});

	const inviteToggle = useInstantToggle<Settings>({
		key: "security:invite",
		label: "초대 링크 지우기",
		checked: form?.inviteFilter ?? false,
		locked: saving,
		onCopy: "초대 링크 지우기를 켰어요.",
		offCopy: "초대 링크 지우기를 껐어요.",
		onOptimistic: (next) => {
			inviteRollback.current = { form: form?.inviteFilter ?? false, baseline: baseline?.inviteFilter ?? false };
			commitExternal({ inviteFilter: next });
		},
		write: (next) => save({ inviteFilter: next }),
		onCommitted: (_next, saved) => void keep(saved),
		onRollback: () => restoreExternal({ inviteFilter: inviteRollback.current.form }, { inviteFilter: inviteRollback.current.baseline }),
	});

	const changeTrap = (request: TrapRequest) =>
		withPending(setBusy, async () => {
			try {
				await keep(await send<Settings>(`${guildUrl}/trap`, "POST", request, "함정 채널을 바꾸지 못했어요.", redirectToLogin));
				if (request.op === "create") void reloadChannels();
				setConfirming(null);
				notifySaved(TRAP_DONE[request.op]);
			} catch (err) {
				setConfirming(null);
				notifyApiError(err, "함정 채널을 바꾸지 못했어요.");
			}
		});

	const emptyMessage = form ? SECURITY_MESSAGE_KEYS.some((key) => form[key] !== null && !form[key].text.trim()) : false;
	const handleSave = async (): Promise<boolean> => {
		try {
			await submit();
			notifySaved("보안 설정을 저장했어요.");
			return true;
		} catch (err) {
			notifyApiError(err, "저장하지 못했어요.");
			return false;
		}
	};

	const channelName = (id: string) => channels?.find((channel) => channel.id === id)?.name;
	const trapMissing = Boolean(data?.trapChannelId && channels && !channelName(data.trapChannelId));
	const trapOn = Boolean(data?.trapChannelId) && !trapMissing;

	return (
		<>
			<SettingsPanel
				panel={{ form, isLoading, error: error ? toError(error, "보안 설정을 불러오지 못했어요.") : null, dirty, saving, handleSave, reload: () => void mutate() }}
				title="보안"
				blockedReason={emptyMessage ? "비어 있는 메시지가 있어요. 글을 쓰거나 기본으로 되돌려 주세요." : undefined}
				notice={
					<InfoBox>
						<p>서버 관리 권한이 있는 멤버와 봇은 막지 않아요.</p>
						<p>지운 글은 암호화해서 7일 동안 보관하고, 메시지 관리 권한이 있는 멤버만 알림에서 볼 수 있어요.</p>
					</InfoBox>
				}
			>
				{(current) => (
					<div className="flex flex-col gap-6">
						<PermissionNotice status={status} />
						<FeatureSection title="알림">
							<Field
								htmlFor="security-alert-channel"
								label="알림 채널"
								description={
									!current.alertChannelId && (current.spamLevel !== "off" || trapOn)
										? "정하지 않으면 누가 걸렸는지 볼 수 없어요. 운영진만 보는 채널을 골라 주세요."
										: "막은 계정과 지운 글을 알려 줘요. 운영진만 보는 채널이 좋아요."
								}
							>
								{channelsError ? (
									<ChannelListError error={channelsError} onRetry={reloadChannels} />
								) : (
									<ChannelSelect
										id="security-alert-channel"
										channels={channels}
										value={current.alertChannelId ?? ""}
										onChange={(value) => patch({ alertChannelId: value || null })}
										types={CHANNEL_TYPE_GROUP.chat}
										noneLabel="받지 않음"
										placeholder="채널을 선택해 주세요"
										disabled={saving}
									/>
								)}
							</Field>
						</FeatureSection>

						<FeatureSection title="도배 차단">
							<Field label="얼마나 빨리 쓰면 도배인가요?" description={describe(SPAM_LEVEL_OPTIONS, current.spamLevel)}>
								<SegmentedControl<SpamLevel> label="도배 기준" value={current.spamLevel} options={SPAM_LEVEL_OPTIONS} onChange={(spamLevel) => patch({ spamLevel })} disabled={saving} />
							</Field>
							<Field label="걸리면 어떻게 할까요?" description={describe(SPAM_ACTION_OPTIONS, current.spamAction)}>
								<SegmentedControl<SpamAction> label="도배 조치" value={current.spamAction} options={SPAM_ACTION_OPTIONS} onChange={(spamAction) => patch({ spamAction })} disabled={saving} />
							</Field>
							<SettingsToggleRow
								title="다른 서버 초대 링크 지우기"
								description="초대 링크가 든 글을 바로 지워요. 이 서버의 초대 링크는 괜찮아요."
								control={<InstantSwitch binding={inviteToggle} aria-label="다른 서버 초대 링크 지우기" />}
							/>
						</FeatureSection>

						<FeatureSection title="허니팟">
							<p className="text-sm text-muted-foreground">아무도 쓰면 안 되는 함정 채널을 두고, 거기에 글을 쓴 스팸 계정을 잡아요. 걸린 계정이 최근 1시간 동안 쓴 글도 지워요.</p>
							{trapOn && data?.trapChannelId ? (
								<div className="flex flex-wrap items-center justify-between gap-3">
									<p className="text-sm font-semibold text-foreground">
										{channelName(data.trapChannelId) ? `#${channelName(data.trapChannelId)}` : "함정 채널"}
										<span className="font-medium text-muted-foreground"> 채널이 함정이에요</span>
									</p>
									<div className="flex flex-wrap gap-2">
										<Button variant="secondary" size="sm" className="pointer-coarse:min-h-11" disabled={busy} onClick={() => void changeTrap({ op: "repost" })}>
											경고 다시 올리기
										</Button>
										<Button variant="danger" size="sm" className="pointer-coarse:min-h-11" disabled={busy} onClick={() => setConfirming({ op: "off" })}>
											허니팟 끄기
										</Button>
									</div>
								</div>
							) : (
								<>
									{trapMissing && <WarningBox>쓰던 함정 채널이 없어졌어요. 새로 정해 주세요.</WarningBox>}
									<Button className="self-start pointer-coarse:min-h-11" variant="primary" loading={busy && !confirming} disabled={busy} onClick={() => void changeTrap({ op: "create" })}>
										함정 채널 만들기
									</Button>
									<Field htmlFor="security-trap-channel" label="이미 있는 채널 쓰기" description="대화하던 채널은 고르지 마세요.">
										<ChannelSelect
											id="security-trap-channel"
											channels={channels}
											value=""
											onChange={(channelId) => channelId && setConfirming({ op: "use", channelId })}
											types={CHANNEL_TYPE_GROUP.chat}
											placeholder="함정으로 쓸 채널을 골라 주세요"
											disabled={busy}
										/>
									</Field>
								</>
							)}
							<Field label="걸리면 어떻게 할까요?" description={describe(TRAP_ACTION_OPTIONS, current.trapAction)}>
								<SegmentedControl<TrapAction> label="허니팟 조치" value={current.trapAction} options={TRAP_ACTION_OPTIONS} onChange={(trapAction) => patch({ trapAction })} disabled={saving} />
							</Field>
						</FeatureSection>

						<FeatureSection title="메시지 꾸미기">
							<SecurityMessageEditor value={current} disabled={saving} onChange={(key, message) => patch({ [key]: message })} />
						</FeatureSection>
					</div>
				)}
			</SettingsPanel>
			<ConfirmDialog
				open={confirming !== null}
				title={confirming?.op === "use" ? `#${channelName(confirming.channelId) ?? "이 채널"} 채널을 함정으로 쓸까요?` : "허니팟을 끌까요?"}
				confirmLabel={confirming?.op === "use" ? "함정으로 쓰기" : "허니팟 끄기"}
				cancelLabel="그대로 두기"
				loading={busy}
				onClose={() => setConfirming(null)}
				onConfirm={() => confirming && void changeTrap(confirming)}
			>
				{confirming?.op === "use"
					? "지금부터 이 채널에 글을 쓰는 멤버는 바로 막히고, 최근 1시간 동안 쓴 글이 지워져요. 대화하던 채널이라면 고르지 마세요."
					: "함정 채널에 올린 경고를 지워요. 채널은 그대로 남으니 필요 없으면 직접 지워 주세요."}
			</ConfirmDialog>
		</>
	);
}
