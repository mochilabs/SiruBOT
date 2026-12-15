import type { BirthdaySettings } from "@sirubot/utils/birthdayCelebration";
import type { GreetingConfig } from "@sirubot/utils/memberGreeting";

import { toApiError } from "@/lib/api-error";
import type { ServerSummary } from "@/lib/server-summary-schema";
import { fetchWithSessionRetry } from "@/lib/swr";

import type { FeatureKey } from "./feature-status";

type Features = ServerSummary["features"];

interface DirectWrite {
	canWrite: (features: Features, next: boolean) => boolean;
	patch: (features: Features, next: boolean) => Features;
	write: (guildId: string, next: boolean) => Promise<void>;
}

interface FeatureSwitchDef {
	label: string;
	isOn: (features: Features) => boolean | null;
	/** Present when the list can write the change itself; otherwise the feature's own screen has to be opened. */
	direct?: DirectWrite;
}

async function putJson(url: string, body: unknown, fallback: string, method: "PUT" | "PATCH" = "PUT"): Promise<void> {
	const res = await fetchWithSessionRetry(url, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) throw await toApiError(res, fallback);
}

async function getJson<T>(url: string, fallback: string): Promise<T> {
	const res = await fetchWithSessionRetry(url);
	if (!res.ok) throw await toApiError(res, fallback);
	return (await res.json()) as T;
}

type GreetingKey = "welcome" | "goodbye";

function greetingSwitch(key: GreetingKey, label: string): FeatureSwitchDef {
	return {
		label,
		isOn: (f) => f[key]?.enabled ?? null,
		direct: {
			canWrite: (f, next) => {
				const data = f[key];
				return data !== null && (!next || Boolean(data.channelId));
			},
			patch: (f, next) => {
				const data = f[key];
				return data ? { ...f, [key]: { ...data, enabled: next } } : f;
			},
			write: async (guildId, next) => {
				const fail = `${label} 상태를 바꾸지 못했어요.`;
				const pair = await getJson<Record<GreetingKey, GreetingConfig | null>>(`/api/servers/${guildId}/greeting`, fail);
				const config = pair[key];
				if (!config) throw new Error(fail);
				await putJson(`/api/servers/${guildId}/greeting`, { [key]: { ...config, enabled: next } }, fail, "PATCH");
			},
		},
	};
}

const putSettings = (guildId: string, body: Record<string, boolean>, label: string) =>
	putJson(`/api/servers/${guildId}/settings`, body, `${label} 상태를 바꾸지 못했어요.`);

type ChatScopeKey = "ai" | "emojiEnlarge" | "quote" | "embedFix";

function chatScopeSwitch(key: ChatScopeKey, label: string, column: string, needsSites = false, route?: string): FeatureSwitchDef {
	return {
		label,
		isOn: (f) => {
			const data = f[key];
			return data ? data.enabled || data.enabledChannelCount > 0 : null;
		},
		direct: {
			canWrite: (f, next) => {
				const data = f[key];
				if (!data) return false;
				if (next) return !needsSites || ("siteCount" in data && data.siteCount > 0);
				return data.enabledChannelCount === 0;
			},
			patch: (f, next) => {
				const data = f[key];
				return data ? { ...f, [key]: { ...data, enabled: next } } : f;
			},
			write: (guildId, next) =>
					route
						? putJson(`/api/servers/${guildId}/${route}`, { [column]: next }, `${label} 상태를 바꾸지 못했어요.`)
						: putSettings(guildId, { [column]: next }, label),
		},
	};
}

const FEATURE_SWITCHES: Partial<Record<FeatureKey, FeatureSwitchDef>> = {
	welcome: greetingSwitch("welcome", "환영 메시지"),
	goodbye: greetingSwitch("goodbye", "작별 메시지"),
	birthday: {
		label: "생일 축하",
		isOn: (f) => f.birthday?.enabled ?? null,
		direct: {
			canWrite: (f, next) => f.birthday !== null && (!next || Boolean(f.birthday.channelId)),
			patch: (f, next) => (f.birthday ? { ...f, birthday: { ...f.birthday, enabled: next } } : f),
			write: async (guildId, next) => {
				const fail = "생일 축하 상태를 바꾸지 못했어요.";
				const url = `/api/servers/${guildId}/birthday`;
				const current = await getJson<BirthdaySettings>(url, fail);
				await putJson(url, { card: { ...current.card, enabled: next }, sendTime: current.sendTime, roleId: current.roleId }, fail);
			},
		},
	},
	starboard: {
		label: "스타보드",
		isOn: (f) => (f.starboard ? Boolean(f.starboard.channelId) : null),
	},
	ai: chatScopeSwitch("ai", "AI 채팅", "enabled", false, "ai"),
	ticket: {
		label: "티켓",
		isOn: (f) => f.ticket?.enabled ?? null,
		direct: {
			canWrite: (f) => f.ticket !== null,
			patch: (f, next) => (f.ticket ? { ...f, ticket: { ...f.ticket, enabled: next } } : f),
			write: (guildId, next) => putJson(`/api/servers/${guildId}/ticket`, { enabled: next }, "티켓 상태를 바꾸지 못했어요."),
		},
	},
	jtc: {
		label: "임시 음성",
		isOn: (f) => f.jtc?.enabled ?? null,
		direct: {
			canWrite: (f, next) => Boolean(f.jtc) && (!next || Boolean(f.jtc?.markerChannelId)),
			patch: (f, next) => (f.jtc ? { ...f, jtc: { ...f.jtc, enabled: next } } : f),
			write: (guildId, next) => putSettings(guildId, { jtcEnabled: next }, "임시 음성"),
		},
	},
	counting: {
		label: "카운팅",
		isOn: (f) => f.counting?.enabled ?? null,
		direct: {
			canWrite: (f, next) => Boolean(f.counting) && (!next || Boolean(f.counting?.channelId)),
			patch: (f, next) => (f.counting ? { ...f, counting: { ...f.counting, enabled: next } } : f),
			write: (guildId, next) => putSettings(guildId, { countingEnabled: next }, "카운팅"),
		},
	},
	flight: {
		label: "항공편 조회",
		isOn: (f) => f.flight?.enabled ?? null,
		direct: {
			canWrite: (f) => f.flight !== null,
			patch: (f, next) => (f.flight ? { ...f, flight: { enabled: next } } : f),
			write: (guildId, next) => putSettings(guildId, { flightEnabled: next }, "항공편 조회"),
		},
	},
	"emoji-enlarge": chatScopeSwitch("emojiEnlarge", "이모지 확대", "emojiEnlargeEnabled"),
	quote: chatScopeSwitch("quote", "메시지 인용", "quoteEnabled"),
	"embed-fix": chatScopeSwitch("embedFix", "임베드 복구", "embedFixEnabled", true),
};

export function getFeatureSwitch(key: FeatureKey): FeatureSwitchDef | null {
	return FEATURE_SWITCHES[key] ?? null;
}
