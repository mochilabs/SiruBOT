"use client";

import { useRef, useState } from "react";
import type { TicketConfig } from "@sirubot/utils/ticket";
import { Ticket as TicketIcon } from "lucide-react";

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

const ticketFetcher = createApiFetcher<TicketConfig>("티켓 설정을 불러오지 못했어요.", { sessionRetry: true });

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
			const saved = await requestJson<TicketConfig>(guildUrl, "PUT", draft, "티켓 설정을 저장하지 못했어요.", redirectToLogin);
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
		onCopy: "티켓을 켰어요.",
		offCopy: "티켓을 껐어요.",
		onOptimistic: (next) => {
			toggleRollbackRef.current = { form: form?.enabled ?? false, baseline: baseline?.enabled ?? false };
			commitExternal({ enabled: next });
		},
		write: (next) => requestJson<TicketConfig>(guildUrl, "PUT", { enabled: next }, "티켓 설정을 저장하지 못했어요.", redirectToLogin),
		onCommitted: (_next, saved) => void mutate(saved, { revalidate: false }),
		onRollback: () => restoreExternal({ enabled: toggleRollbackRef.current.form }, { enabled: toggleRollbackRef.current.baseline }),
	});

	const persist = (): Promise<boolean> =>
		submit().then(
			() => true,
			(err: unknown) => {
				notifyApiError(err, "저장에 실패했어요.");
				return false;
			},
		);

	const handleSave = async (): Promise<boolean> => {
		const ok = await persist();
		if (ok) notifySaved("티켓 설정을 저장했어요.");
		return ok;
	};

	const publish = async (channelId: string | null) => {
		await withPending(setPosting, async () => {
			await requestJson<unknown>(`${guildUrl}/post`, "POST", channelId ? { channelId } : {}, "티켓 패널을 게시하지 못했어요.", redirectToLogin).then(
				() => {
					void mutate();
					notifySaved("티켓 패널을 게시했어요.");
					setPostBurst((n) => n + 1);
				},
				(err: unknown) => notifyApiError(err, "게시에 실패했어요."),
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
		error: error ? toError(error, "티켓 설정을 불러오지 못했어요.") : null,
		dirty,
		saving,
		handleSave,
		reload: () => void mutate(),
	};

	return (
		<SettingsPanel
			panel={panel}
			icon={<TicketIcon size={20} />}
			title="티켓"
			description="유저가 비공개 상담 채널을 열어 관리자/스태프와 1:1로 소통할 수 있는 기능이에요."
			toggle={toggle}
			enabled={form?.enabled}
		>
			{(current) => (
				<div className="flex flex-col gap-6">
					<FeatureSection title="기본">
						<Field label="티켓 생성 카테고리" description="유저가 티켓을 열었을 때 채널이 생성될 카테고리를 선택해요.">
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
									placeholder="카테고리를 선택해 주세요"
								/>
							)}
						</Field>

						<Field label="담당자 역할" description="티켓 채널을 열람하고 관리할 스태프 역할이에요. 서버 관리자는 따로 고르지 않아도 들어가요.">
							{rolesError ? (
								<ChannelListError error={rolesError} onRetry={reloadRoles} />
							) : (
								<RoleSelect roles={roles} multiple value={current.supportRoleIds} onChange={(vals) => patch({ supportRoleIds: vals })} disabled={saving} placeholder="담당자 역할을 선택해 주세요" />
							)}
						</Field>

						<Field label="로그 채널" description="티켓이 종료될 때 마감 사유와 요약 내역을 남길 채널을 선택해요.">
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
									placeholder="로그 채널을 선택해 주세요"
								/>
							)}
						</Field>

						<Field label="유저당 동시 오픈 티켓 수" description="유저 한 명이 동시에 열어둘 수 있는 최대 티켓 개수예요 (도배 방지).">
							<Slider
								hideLabel
								label="유저당 동시 오픈 티켓 수"
								value={current.maxOpenPerUser}
								onChange={(val) => patch({ maxOpenPerUser: val })}
								min={1}
								max={5}
								step={1}
								formatValue={(v) => `${v}개`}
								disabled={saving}
							/>
						</Field>
					</FeatureSection>

					<FeatureSection title="패널">
						<p className="text-xs text-muted-foreground sm:text-sm">
							디스코드에서 <code>/티켓 패널</code> 명령어로도 게시할 수 있어요. 이미 게시된 패널이 있으면 이전 메시지는 지워져요.
						</p>

						<Field label="패널 제목" description="디스코드 채널에 게시될 티켓 오픈 패널의 제목이에요.">
							<Input value={current.panelTitle} onChange={(e) => patch({ panelTitle: e.target.value })} maxLength={100} disabled={saving} placeholder="고객지원 티켓" />
						</Field>

						<Field label="패널 안내 문구" description="패널 임베드에 들어갈 상세 안내 메시지예요.">
							<Textarea
								value={current.panelDescription}
								onChange={(e) => patch({ panelDescription: e.target.value })}
								maxLength={1000}
								rows={3}
								disabled={saving}
								placeholder="아래 버튼을 눌러 담당자와 1:1 비공개 상담 채널을 개설해요."
							/>
						</Field>

						<Field label="게시 채널" description="선택한 채널에 티켓 오픈 패널을 게시해요.">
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
											placeholder="패널을 게시할 채널을 선택해 주세요"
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
