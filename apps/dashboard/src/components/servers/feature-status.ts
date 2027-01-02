import { THEME_PRESET_LABELS } from "@sirubot/utils/guildSettingsContract";

import { REPEAT_MODE_LABELS } from "@/lib/guild-settings-options";
import type { ServerSummary } from "@/lib/server-summary-schema";
import type { DiscordChannelSummary } from "@/types/discord";

import type { ServerTabKey } from "./server-tabs";

export type FeatureKey = Exclude<ServerTabKey, "home"> | "open-player";

export type StatusTone = "default" | "muted" | "warning";

export interface StatusLine {
	text: string;
	tone: StatusTone;
}

export interface FeatureStatusLookups {
	channels: readonly Pick<DiscordChannelSummary, "id" | "name">[] | null;
}

const FAILED_STATUS: StatusLine = { text: "상태를 불러오지 못했어요", tone: "warning" };
const OFF_STATUS: StatusLine = { text: "꺼짐", tone: "muted" };

function formatChannel(channelId: string, channels: FeatureStatusLookups["channels"]): string {
	if (channels === null) return "채널 지정됨";
	const found = channels.find((channel) => channel.id === channelId);
	return found ? `#${found.name}` : "지워진 채널";
}

function greetingStatus(
	data: ServerSummary["features"]["welcome"],
	channels: FeatureStatusLookups["channels"],
): StatusLine {
	if (!data) return FAILED_STATUS;
	if (!data.enabled) return OFF_STATUS;
	if (!data.channelId) return { text: "채널을 골라 주세요", tone: "warning" };
	const channel = formatChannel(data.channelId, channels);
	return { text: data.useImage ? `${channel}, 카드 이미지` : channel, tone: "default" };
}

/** Scope text for a channel-scoped feature, or null when it is off everywhere. */
function chatScopeText(data: NonNullable<ServerSummary["features"]["ai"]>): string | null {
	if (data.enabled) return data.disabledChannelCount > 0 ? `모든 채널, ${data.disabledChannelCount}개 제외` : "모든 채널";
	return data.enabledChannelCount > 0 ? `채널 ${data.enabledChannelCount}개` : null;
}

function chatScopeStatus(data: ServerSummary["features"]["ai"]): StatusLine {
	if (!data) return FAILED_STATUS;
	const scope = chatScopeText(data);
	return scope ? { text: scope, tone: "default" } : OFF_STATUS;
}

export function featureStatusLine(
	key: FeatureKey,
	summary: ServerSummary | null,
	lookups: FeatureStatusLookups = { channels: null },
): StatusLine {
	if (key === "stats") return { text: "재생 기록과 순위", tone: "default" };
	if (key === "channel-features") return { text: "AI 채팅, 채팅 유틸, 명령어", tone: "default" };
	if (key === "open-player") return { text: "웹에서 재생과 대기열 조작", tone: "default" };
	if (!summary) return FAILED_STATUS;

	const { channels } = lookups;
	const { features } = summary;

	switch (key) {
		case "channels": {
			const data = features.channels;
			if (!data) return FAILED_STATUS;
			const parts = [
				data.panelChannelId ? `패널 ${formatChannel(data.panelChannelId, channels)}` : "패널 없음",
				data.voiceChannelId ? `기본 음성 ${formatChannel(data.voiceChannelId, channels)}` : "기본 음성 없음",
			];
			if (data.hasDjRole) parts.push("DJ 역할 있음");
			const configured = Boolean(data.panelChannelId || data.voiceChannelId || data.hasDjRole);
			return { text: parts.join(", "), tone: configured ? "default" : "muted" };
		}
		case "social": {
			const data = features.social;
			if (!data) return FAILED_STATUS;
			if (data.total === 0) return { text: "등록된 알림 없음", tone: "muted" };
			if (data.needsAttention > 0) {
				return { text: `알림 ${data.total}개, ${data.needsAttention}개 확인 필요`, tone: "warning" };
			}
			return { text: `알림 ${data.total}개`, tone: "default" };
		}
		case "profile": {
			const data = features.profile;
			if (!data) return FAILED_STATUS;
			return { text: `테마 ${THEME_PRESET_LABELS[data.themePreset]}`, tone: "default" };
		}
		case "assets": {
			const data = features.assets;
			if (!data) return FAILED_STATUS;
			return data.count === 0
				? { text: "이미지 없음", tone: "muted" }
				: { text: `이미지 ${data.count}개`, tone: "default" };
		}
		case "music": {
			const data = features.music;
			if (!data) return FAILED_STATUS;
			return {
				text: `볼륨 ${data.volume}%, ${REPEAT_MODE_LABELS[data.repeat]}, 추천곡 ${data.related ? "켬" : "끔"}`,
				tone: "default",
			};
		}
		case "welcome":
			return greetingStatus(features.welcome, channels);
		case "goodbye":
			return greetingStatus(features.goodbye, channels);
		case "role-panels": {
			const data = features.rolePanels;
			if (!data) return FAILED_STATUS;
			return data.count === 0
				? { text: "패널 없음", tone: "muted" }
				: { text: `패널 ${data.count}개`, tone: "default" };
		}
		case "ticket": {
			const data = features.ticket;
			if (!data) return FAILED_STATUS;
			if (!data.enabled) return OFF_STATUS;
			const panelText = data.posted && data.panelChannelId ? `패널 ${formatChannel(data.panelChannelId, channels)}` : "패널 미게시";
			return { text: `열린 티켓 ${data.openCount}개, ${panelText}`, tone: "default" };
		}
		case "security": {
			const data = features.security;
			if (!data) return FAILED_STATUS;
			const on = [data.verify && "새 멤버 인증", data.spam && "도배 차단", data.invites && "초대 링크", data.trap && "허니팟"].filter(Boolean);
			return on.length > 0 ? { text: on.join(", "), tone: "default" } : { text: "아직 켠 기능이 없어요", tone: "muted" };
		}
		case "starboard": {
			const data = features.starboard;
			if (!data) return FAILED_STATUS;
			if (!data.channelId) return OFF_STATUS;
			return {
				text: `${formatChannel(data.channelId, channels)}, ${data.emoji} ${data.threshold}개`,
				tone: "default",
			};
		}
		case "jtc": {
			const data = features.jtc;
			if (!data) return FAILED_STATUS;
			if (!data.enabled) return OFF_STATUS;
			if (!data.markerChannelId) return { text: "입장용 채널을 만들어 주세요", tone: "warning" };
			return { text: `마커 ${formatChannel(data.markerChannelId, channels)}`, tone: "default" };
		}
		case "birthday": {
			const data = features.birthday;
			if (!data) return FAILED_STATUS;
			if (!data.enabled) return OFF_STATUS;
			if (!data.channelId) return { text: "채널을 골라 주세요", tone: "warning" };
			return { text: `${formatChannel(data.channelId, channels)}, 매일 ${data.sendTime}`, tone: "default" };
		}
		case "counting": {
			const data = features.counting;
			if (!data) return FAILED_STATUS;
			if (!data.enabled) return OFF_STATUS;
			if (!data.channelId) return { text: "채널을 골라 주세요", tone: "warning" };
			return { text: formatChannel(data.channelId, channels), tone: "default" };
		}
		case "custom-commands": {
			const data = features.customCommands;
			if (!data) return FAILED_STATUS;
			return data.count === 0
				? { text: "명령어 없음", tone: "muted" }
				: { text: `명령어 ${data.count}개`, tone: "default" };
		}
		case "scheduled-messages": {
			const data = features.scheduledMessages;
			if (!data) return FAILED_STATUS;
			return data.active === 0
				? { text: "예약 없음", tone: "muted" }
				: { text: `예약 ${data.active}개`, tone: "default" };
		}
		case "giveaways": {
			const data = features.giveaways;
			if (!data) return FAILED_STATUS;
			return data.running === 0
				? { text: "진행 중인 나눔 없음", tone: "muted" }
				: { text: `진행 중 ${data.running}개`, tone: "default" };
		}
		case "ai":
			return chatScopeStatus(features.ai);
		case "emoji-enlarge":
			return chatScopeStatus(features.emojiEnlarge);
		case "quote":
			return chatScopeStatus(features.quote);
		case "command-channels": {
			const data = features.commandChannels;
			if (!data) return FAILED_STATUS;
			const everywhere = (scope: typeof data.music) => scope.enabled && scope.disabledChannelCount === 0;
			if (everywhere(data.music) && everywhere(data.other)) return { text: "모든 채널", tone: "muted" };
			const text = (scope: typeof data.music) => chatScopeText(scope) ?? "허용 채널 없음";
			return { text: `음악 ${text(data.music)}, 그 외 ${text(data.other)}`, tone: "default" };
		}
		case "embed-fix": {
			const data = features.embedFix;
			if (!data) return FAILED_STATUS;
			const scopeText = chatScopeText(data);
			if (!scopeText) return OFF_STATUS;
			if (data.siteCount === 0) {
				return { text: "사이트를 골라 주세요", tone: "warning" };
			}
			return { text: `${scopeText}, 사이트 ${data.siteCount}개`, tone: "default" };
		}
		case "flight":
			return chatScopeStatus(features.flight);
	}
}
