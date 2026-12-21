import Link from "next/link";
import { useRouter } from "next/navigation";
import { getOnboardingIntent, type OnboardingIntentId } from "@sirubot/utils/onboarding";
import { ArrowRight } from "lucide-react";

import { ChannelSelect } from "@/components/discord/channel-select";
import { CHANNEL_TYPE_GROUP } from "@/components/discord/discord-options";
import { Field } from "@/components/primitives/field";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useGuildChannels, useGuildSettings } from "@/hooks/use-guild-settings";
import { ApiError, toApiError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import type { ServerSummary } from "@/lib/server-summary-schema";
import type { GreetingPair } from "@/types/member-greeting";

import { FeatureSwitchButton } from "../feature-list";
import { FEATURE_MAP } from "../feature-registry";

import { INTENT_ICONS } from "./intent-icons";

interface SetupProps {
	guildId: string;
	summary: ServerSummary;
	patchSummary: (updater: (prev: ServerSummary) => ServerSummary) => void;
	reloadSummary: () => void;
}

const NONE_LABEL = "사용 안 함";

function SetupField({ label, description, children }: { label: string; description: string; children: React.ReactNode }) {
	return (
		<Field label={label} description={description} className="sm:max-w-none">
			{children}
		</Field>
	);
}

function MusicSetup({ guildId, summary, reloadSummary }: SetupProps) {
	const { channels } = useGuildChannels(guildId, true);
	const { settings, save, saving } = useGuildSettings(guildId);
	const panelChannelId = settings?.panelChannelId ?? summary.features.channels?.panelChannelId ?? "";
	const voiceChannelId = settings?.voiceChannelId ?? summary.features.channels?.voiceChannelId ?? "";

	const saveChannel = async (patch: { panelChannelId: string | null } | { voiceChannelId: string | null }) => {
		try {
			await save(patch);
			notifySaved("저장했어요.");
			reloadSummary();
		} catch (error) {
			notifyApiError(error, "설정을 저장하지 못했어요.");
		}
	};

	return (
		<div className="flex flex-col gap-5">
			<SetupField label="음악 패널 채널" description="이 채널에 곡 이름이나 링크만 보내도 바로 틀어요. 보낸 메시지는 지워지니 음악 전용 채널이 좋아요.">
				<ChannelSelect
					channels={channels}
					types={CHANNEL_TYPE_GROUP.chat}
					noneLabel={NONE_LABEL}
					placeholder={NONE_LABEL}
					value={panelChannelId}
					onChange={(value: string) => void saveChannel({ panelChannelId: value || null })}
					disabled={saving || channels === null}
				/>
			</SetupField>
			<div className="border-t border-border-subtle pt-5">
				<SetupField label="기본 음성 채널 (선택)" description="/재생을 쓰면 이 채널로 바로 들어가요.">
					<ChannelSelect
						channels={channels}
						types={CHANNEL_TYPE_GROUP.voice}
						noneLabel={NONE_LABEL}
						placeholder={NONE_LABEL}
						value={voiceChannelId}
						onChange={(value: string) => void saveChannel({ voiceChannelId: value || null })}
						disabled={saving || channels === null}
					/>
				</SetupField>
			</div>
		</div>
	);
}

async function saveWelcomeChannel(guildId: string, channelId: string | null): Promise<void> {
	const fail = "환영 메시지 채널을 저장하지 못했어요.";
	const url = `/api/servers/${guildId}/greeting`;
	const current = await fetch(url, { cache: "no-store" });
	if (!current.ok) throw await toApiError(current, fail);
	const welcome = ((await current.json()) as GreetingPair).welcome;
	if (!welcome) throw new Error(fail);
	const res = await fetch(url, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ welcome: { ...welcome, channelId } }),
	});
	if (!res.ok) throw await toApiError(res, fail);
}

function CommunitySetup({ guildId, summary, patchSummary, reloadSummary }: SetupProps) {
	const router = useRouter();
	const { channels } = useGuildChannels(guildId, true);
	const welcome = summary.features.welcome;
	const feature = FEATURE_MAP.get("welcome");

	const changeChannel = async (value: string) => {
		const channelId = value || null;
		try {
			await saveWelcomeChannel(guildId, channelId);
			patchSummary((prev) => (prev.features.welcome ? { ...prev, features: { ...prev.features, welcome: { ...prev.features.welcome, channelId } } } : prev));
			notifySaved("저장했어요.");
			reloadSummary();
		} catch (error) {
			notifyApiError(error, "환영 메시지 채널을 저장하지 못했어요.");
		}
	};

	const handleAuthError = (error: unknown) => {
		if (error instanceof ApiError && error.status === 401) router.push(`/api/auth/signin?callbackUrl=${encodeURIComponent(`/servers/${guildId}/onboarding`)}`);
	};

	return (
		<div className="flex flex-col gap-5">
			<SetupField label="환영 메시지 채널" description="새 멤버가 들어오면 이 채널에 환영 카드를 보내요.">
				<ChannelSelect
					channels={channels}
					types={CHANNEL_TYPE_GROUP.chat}
					noneLabel={NONE_LABEL}
					placeholder={NONE_LABEL}
					value={welcome?.channelId ?? ""}
					onChange={(value: string) => void changeChannel(value)}
					disabled={channels === null || !welcome}
				/>
			</SetupField>
			{feature && (
				<div className="flex items-center justify-between gap-3 border-t border-border-subtle pt-5">
					<div className="min-w-0">
						<p className="text-base font-semibold text-foreground">환영 메시지</p>
						<p className="text-xs text-muted-foreground">{welcome?.channelId ? "켜면 바로 보내기 시작해요." : "채널을 먼저 골라 주세요."}</p>
					</div>
					<FeatureSwitchButton
						guildId={guildId}
						feature={feature}
						summary={summary}
						moduleOff={false}
						patchSummary={patchSummary}
						reloadSummary={reloadSummary}
						onOpen={() => toast.info("환영 메시지 채널을 먼저 골라 주세요.")}
						onAuthError={handleAuthError}
					/>
				</div>
			)}
			<p className="border-t border-border-subtle pt-5 text-sm text-muted-foreground">역할 패널, 티켓, 임시 음성은 마지막 화면에서 이어서 설정할 수 있어요.</p>
		</div>
	);
}

function AiSetup({ guildId, summary, patchSummary, reloadSummary }: SetupProps) {
	const router = useRouter();
	const feature = FEATURE_MAP.get("ai");
	const handleAuthError = (error: unknown) => {
		if (error instanceof ApiError && error.status === 401) router.push(`/api/auth/signin?callbackUrl=${encodeURIComponent(`/servers/${guildId}/onboarding`)}`);
	};
	if (!feature) return null;
	return (
		<div className="flex items-center justify-between gap-3">
			<div className="min-w-0">
				<p className="text-base font-semibold text-foreground">서버 전체에서 AI 대화</p>
				<p className="text-xs text-muted-foreground">시루를 멘션하면 AI가 답해요. 채널별 설정은 나중에 바꿀 수 있어요.</p>
			</div>
			<FeatureSwitchButton
				guildId={guildId}
				feature={feature}
				summary={summary}
				moduleOff={false}
				patchSummary={patchSummary}
				reloadSummary={reloadSummary}
				onOpen={() => undefined}
				onAuthError={handleAuthError}
			/>
		</div>
	);
}

function AlertsSetup({ guildId }: SetupProps) {
	return (
		<div className="flex flex-col items-start gap-3">
			<p className="text-sm text-muted-foreground">받을 채널과 스트리머를 고르는 화면으로 가요. 알림을 하나 추가하면 끝나요.</p>
			<Link href={`/servers/${guildId}?tab=social`} className={buttonVariants({ variant: "secondary", className: "pointer-coarse:min-h-11" })}>
				소셜 알림 열기
				<ArrowRight size={14} aria-hidden />
			</Link>
		</div>
	);
}

const SETUPS: Record<OnboardingIntentId, (props: SetupProps) => React.ReactNode> = {
	music: MusicSetup,
	community: CommunitySetup,
	ai: AiSetup,
	alerts: AlertsSetup,
};

interface IntentSetupStepProps extends SetupProps {
	intent: OnboardingIntentId;
	last: boolean;
	onNext: () => void;
}

export function IntentSetupStep({ intent, last, onNext, ...setup }: IntentSetupStepProps) {
	const { label, description } = getOnboardingIntent(intent);
	const Icon = INTENT_ICONS[intent];
	const Setup = SETUPS[intent];
	return (
		<div className="flex flex-col gap-5">
			<div className="flex flex-col items-center gap-1 text-center">
				<span aria-hidden className="mb-2 flex size-12 items-center justify-center rounded-control bg-surface-3 text-primary-text">
					<Icon size={24} />
				</span>
				<h2 className="text-xl font-bold text-foreground">{label}</h2>
				<p className="text-sm text-muted-foreground">{description}</p>
			</div>
			<div className="rounded-card bg-card p-4 shadow-sm sm:p-6">
				<Setup {...setup} />
			</div>
			<div className="flex items-center justify-between gap-3">
				<Button variant="ghost" onClick={onNext} className="pointer-coarse:min-h-11">
					건너뛰기
				</Button>
				<Button variant="cta" onClick={onNext} className="pointer-coarse:min-h-11">
					{last ? "마치기" : "다음"}
				</Button>
			</div>
		</div>
	);
}
