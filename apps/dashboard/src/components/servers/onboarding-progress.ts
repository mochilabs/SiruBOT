import type { OnboardingIntentId } from "@sirubot/utils/onboarding";

import type { ServerSummary } from "@/lib/server-summary-schema";

import type { ServerTabKey } from "./server-tabs";

export interface OnboardingItem {
	key: string;
	label: string;
	done: boolean;
	tab: ServerTabKey;
	/** Not counted toward "n/m 완료". */
	optional?: boolean;
}

export interface OnboardingIntentProgress {
	intent: OnboardingIntentId;
	items: OnboardingItem[];
}

export interface OnboardingTotals {
	done: number;
	total: number;
}

function itemsFor(intent: OnboardingIntentId, f: ServerSummary["features"]): OnboardingItem[] {
	switch (intent) {
		case "music":
			return [
				{ key: "music-panel", label: "음악 패널 채널 정하기", done: Boolean(f.channels?.panelChannelId), tab: "channels" },
				{ key: "music-voice", label: "기본 음성 채널 정하기", done: Boolean(f.channels?.voiceChannelId), tab: "channels", optional: true },
			];
		case "community":
			return [
				{ key: "welcome", label: "환영 메시지 켜기", done: Boolean(f.welcome?.enabled && f.welcome.channelId), tab: "welcome" },
				{ key: "role-panels", label: "역할 패널 만들기", done: (f.rolePanels?.count ?? 0) > 0, tab: "role-panels" },
				{ key: "ticket", label: "티켓 패널 올리기", done: Boolean(f.ticket?.posted), tab: "ticket" },
				{ key: "jtc", label: "임시 음성 채널 켜기", done: Boolean(f.jtc?.enabled), tab: "jtc" },
			];
		case "ai":
			return [{ key: "ai", label: "AI 채팅 켜기", done: Boolean(f.ai && (f.ai.enabled || f.ai.enabledChannelCount > 0)), tab: "ai" }];
		case "alerts":
			return [{ key: "social", label: "소셜 알림 추가하기", done: (f.social?.total ?? 0) > 0, tab: "social" }];
	}
}

export function getOnboardingProgress(intents: readonly OnboardingIntentId[], summary: ServerSummary): OnboardingIntentProgress[] {
	return intents.map((intent) => ({ intent, items: itemsFor(intent, summary.features) }));
}

export function countOnboardingProgress(progress: readonly OnboardingIntentProgress[]): OnboardingTotals {
	const required = progress.flatMap((entry) => entry.items).filter((item) => !item.optional);
	return { done: required.filter((item) => item.done).length, total: required.length };
}
