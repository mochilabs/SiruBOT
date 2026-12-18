"use client";

import { useRef, useState } from "react";
import { TICKET_CONFIG_DEFAULTS, type TicketConfig } from "@sirubot/utils/ticket";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { RoleSelect } from "@/components/discord/role-select";
import { SendFlyIcon } from "@/components/motion/form-icons";
import { Field } from "@/components/primitives/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { useGuildChannels, useGuildRoles } from "@/hooks/use-guild-settings";
import { useResourceForm } from "@/hooks/use-resource-form";
import { toApiError, toError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

import { FeatureSection } from "./feature-layout";
import { useInstantToggle } from "./instant-switch";
import { SettingsPanel } from "./settings-panel";
import { ChannelListError } from "./settings-shared";
import { TicketManagePanel } from "./ticket-manage-panel";

type TicketForm = Omit<TicketConfig, "panelMessageId">;

const ticketFetcher = createApiFetcher<TicketConfig>("티켓 설정 불러오기 실패", { sessionRetry: true });

const toTicketForm = (config: TicketConfig): TicketForm => ({
	enabled: config.enabled,
	categoryId: config.categoryId,
	supportRoleIds: config.supportRoleIds,
	logChannelId: config.logChannelId,
	maxOpenPerUser: config.maxOpenPerUser,
	panelTitle: config.panelTitle,
	panelDescription: config.panelDescription,
	panelChannelId: config.panelChannelId,
});

async function requestJson<T>(url: string, method: "PUT" | "POST", body: unknown, fallback: string, onUnauthorized: () => void): Promise<T> {
	const res = await fetch(url, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) {
		const apiError = await toApiError(res, fallback);
		if (apiError.status === 401) onUnauthorized();
		throw apiError;
	}
	return (await res.json()) as T;
}

export function TicketSettings({ guildId }: { guildId: string }) {
	const { data, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<TicketConfig>(guildId, "/ticket", { fetcher: ticketFetcher });
	const { channels, error: channelsError, reload: reloadChannels } = useGuildChannels(guildId, true);
	const { roles, error: rolesError, reload: reloadRoles } = useGuildRoles(guildId, true);

	const { form, baseline, dirty, saving, patch, commitExternal, restoreExternal, submit } = useResourceForm<TicketForm, TicketConfig>({
		data,
		map: toTicketForm,
		save: async (draft) => {
			const saved = await requestJson<TicketConfig>(guildUrl, "PUT", draft, "티켓 설정 저장 실패", redirectToLogin);
			await mutate(saved, { revalidate: false });
			return saved;
		},
	});
	const [posting, setPosting] = useState(false);
	const [postBurst, setPostBurst] = useState(0);
	const toggleRollbackRef = useRef<{ form: boolean; baseline: boolean }>({ form: false, baseline: false });

	const toggle = useInstantToggle<TicketConfig>({
		key: "ticket",
		label: "티켓",
		checked: form?.enabled ?? false,
		locked: saving,
		onCopy: "티켓 켜짐",
		offCopy: "티켓 꺼짐",
		onOptimistic: (next) => {
			toggleRollbackRef.current = { form: form?.enabled ?? false, baseline: baseline?.enabled ?? false };
			commitExternal({ enabled: next });
		},
		write: (next) => requestJson<TicketConfig>(guildUrl, "PUT", { enabled: next }, "티켓 설정 저장 실패", redirectToLogin),
		onCommitted: (_next, saved) => void mutate(saved, { revalidate: false }),
		onRollback: () => restoreExternal({ enabled: toggleRollbackRef.current.form }, { enabled: toggleRollbackRef.current.baseline }),
	});

	const persist = (): Promise<boolean> =>
		submit().then(
			() => true,
			(err: unknown) => {
				notifyApiError(err, "저장 실패");
				return false;
			},
		);

	const handleSave = async (): Promise<boolean> => {
		const ok = await persist();
		if (ok) notifySaved("티켓 설정 저장됨");
		return ok;
	};

	const publish = async (channelId: string | null) => {
		await withPending(setPosting, async () => {
			await requestJson<unknown>(`${guildUrl}/post`, "POST", channelId ? { channelId } : {}, "티켓 패널 게시 실패", redirectToLogin).then(
				() => {
					void mutate();
					notifySaved("티켓 패널 게시됨");
					setPostBurst((n) => n + 1);
				},
				(err: unknown) => notifyApiError(err, "게시 실패"),
			);
		});
	};

	const handleSaveAndPublish = async () => {
		if (!form || toggle.pending) return;
		if (dirty && !(await persist())) return;
		await publish(form.panelChannelId);
	};

	const panel = {
		form,
		isLoading,
		error: error ? toError(error, "티켓 설정 불러오기 실패") : null,
		dirty,
		saving,
		handleSave,
		reload: () => void mutate(),
	};

	return (
		<SettingsPanel
			panel={panel}
			title="티켓"
			description="1:1 비공개 상담 티켓 채널 관리"
			toggle={toggle}
			enabled={form?.enabled}
		>
			{(current) => (
				<div className="flex flex-col gap-6">
					<FeatureSection title="기본">
						<Field label="티켓 생성 카테고리">
							{channelsError ? (
								<ChannelListError error={channelsError} onRetry={reloadChannels} />
							) : (
								<ChannelSelect
									channels={channels}
									value={current.categoryId ?? ""}
									onChange={(val) => patch({ categoryId: val || null })}
									types={CHANNEL_TYPE_GROUP.category}
									groupByCategory={false}
									noneLabel="카테고리 없음 (최상단 생성)"
									disabled={saving}
									placeholder="카테고리 선택"
								/>
							)}
						</Field>

						<Field label="담당자 역할" description="서버 관리자는 기본 포함">
							{rolesError ? (
								<ChannelListError error={rolesError} onRetry={reloadRoles} />
							) : (
								<RoleSelect roles={roles} multiple value={current.supportRoleIds} onChange={(vals) => patch({ supportRoleIds: vals })} disabled={saving} placeholder="담당자 역할 선택" />
							)}
						</Field>

						<Field label="로그 채널" description="마감 사유·요약 기록 채널">
							{channelsError ? (
								<ChannelListError error={channelsError} onRetry={reloadChannels} />
							) : (
								<ChannelSelect
									channels={channels}
									value={current.logChannelId ?? ""}
									onChange={(val) => patch({ logChannelId: val || null })}
									types={CHANNEL_TYPE_GROUP.chat}
									noneLabel="로그 남기지 않음"
									disabled={saving}
									placeholder="로그 채널 선택"
								/>
							)}
						</Field>

						<Slider
							label="유저당 동시 오픈 티켓 수"
							value={current.maxOpenPerUser}
							onChange={(val) => patch({ maxOpenPerUser: val })}
							min={1}
							max={5}
							step={1}
							resetValue={TICKET_CONFIG_DEFAULTS.maxOpenPerUser}
							formatValue={(v) => `${v}개`}
							disabled={saving}
						/>
					</FeatureSection>

					<FeatureSection title="패널">
						<p className="text-xs text-muted-foreground sm:text-sm">
							재게시 시 기존 패널 메시지는 삭제돼요.
						</p>

						<Field label="패널 제목">
							<Input value={current.panelTitle} onChange={(e) => patch({ panelTitle: e.target.value })} maxLength={100} disabled={saving} placeholder="고객지원 티켓" />
						</Field>

						<Field label="패널 안내 문구">
							<Textarea
								value={current.panelDescription}
								onChange={(e) => patch({ panelDescription: e.target.value })}
								maxLength={1000}
								rows={3}
								disabled={saving}
								placeholder="버튼을 눌러 담당자와 1:1 비공개 상담을 시작해 주세요."
							/>
						</Field>

						<Field label="게시 채널">
							{channelsError ? (
								<ChannelListError error={channelsError} onRetry={reloadChannels} />
							) : (
								<div className="flex flex-col gap-2 sm:flex-row">
									<div className="min-w-0 flex-1">
										<ChannelSelect
											channels={channels}
											value={current.panelChannelId ?? ""}
											onChange={(val) => patch({ panelChannelId: val || null })}
											types={CHANNEL_TYPE_GROUP.chat}
											noneLabel="채널 선택 안 함"
											disabled={saving || posting}
											placeholder="채널 선택"
										/>
									</div>
									<Button variant="secondary" className="shrink-0" onClick={() => void handleSaveAndPublish()} disabled={posting || saving || toggle.pending || !current.panelChannelId}>
										<SendFlyIcon burstKey={postBurst} size={14} /> {posting ? "게시 중..." : "저장하고 게시"}
									</Button>
								</div>
							)}
						</Field>
					</FeatureSection>

					<FeatureSection title="열린 티켓">
						<TicketManagePanel guildId={guildId} />
					</FeatureSection>
				</div>
			)}
		</SettingsPanel>
	);
}
