import type { BirthdaySettings } from "@sirubot/utils/birthdayCelebration";
import { type ChannelToggle, channelToggleColumns, normalizeChannelToggle, readChannelToggle, restoreChannelToggleDefault, setChannelToggleDefault } from "@sirubot/utils/guildSettingsContract";
import { DEFAULT_GREETINGS, type GreetingConfig, type GreetingKind } from "@sirubot/utils/memberGreeting";

import { toApiError } from "@/lib/api-error";
import type { ServerSummary } from "@/lib/server-summary-schema";
import { fetchWithSessionRetry } from "@/lib/swr";
import type { GreetingPair } from "@/types/member-greeting";
import type { GuildSettings } from "@/types/settings";

import type { FeatureKey } from "./feature-status";

type Features = ServerSummary["features"];

/** Puts back what the write changed; needed only when writing the opposite value would lose data. */
export type UndoWrite = () => Promise<void>;

interface DirectWrite {
	/** The resource the feature's own screen loads, reloaded after the write so that screen never saves old values back. */
	path: "/greeting" | "/birthday" | "/ai" | "/ticket" | "/settings";
	canWrite: (features: Features, next: boolean) => boolean;
	patch: (features: Features, next: boolean) => Features;
	write: (guildId: string, next: boolean) => Promise<void | UndoWrite>;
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
	const res = await fetchWithSessionRetry(url, { cache: "no-store" });
	if (!res.ok) throw await toApiError(res, fallback);
	return (await res.json()) as T;
}

/** A server that never saved a greeting has no row yet, so its changes start from the defaults. */
export async function saveGreetingFields(guildId: string, kind: GreetingKind, changes: Partial<GreetingConfig>, fallback: string): Promise<void> {
	const url = `/api/servers/${guildId}/greeting`;
	const pair = await getJson<GreetingPair>(url, fallback);
	await putJson(url, { [kind]: { ...(pair[kind] ?? DEFAULT_GREETINGS[kind]), ...changes } }, fallback, "PATCH");
}

function greetingSwitch(key: GreetingKind, label: string): FeatureSwitchDef {
	return {
		label,
		isOn: (f) => f[key]?.enabled ?? null,
		direct: {
			path: "/greeting",
			canWrite: (f, next) => {
				const data = f[key];
				return data !== null && (!next || Boolean(data.channelId));
			},
			patch: (f, next) => {
				const data = f[key];
				return data ? { ...f, [key]: { ...data, enabled: next } } : f;
			},
			write: (guildId, next) => saveGreetingFields(guildId, key, { enabled: next }, `${label} 상태를 바꾸지 못했어요.`),
		},
	};
}

const putSettings = (guildId: string, body: Record<string, boolean>, label: string) =>
	putJson(`/api/servers/${guildId}/settings`, body, `${label} 상태를 바꾸지 못했어요.`);

type ChatScopeKey = "ai" | "emojiEnlarge" | "quote" | "embedFix" | "flight";

/**
 * Flips the server default the same way the feature page's header switch does: channel exceptions
 * stay, except the ones the new default makes redundant.
 */
async function writeChannelDefault(guildId: string, key: ChatScopeKey, next: boolean, label: string): Promise<UndoWrite> {
	const fail = `${label} 상태를 바꾸지 못했어요.`;
	const previous = await updateChannelToggle(guildId, key, (current) => setChannelToggleDefault(current, next), fail);
	return async () => {
		await updateChannelToggle(guildId, key, (current) => restoreChannelToggleDefault(current, previous), fail);
	};
}

async function updateChannelToggle(guildId: string, key: ChatScopeKey, change: (current: ChannelToggle) => ChannelToggle, fail: string): Promise<ChannelToggle> {
	if (key === "ai") {
		const url = `/api/servers/${guildId}/ai`;
		const policy = await getJson<ChannelToggle>(url, fail);
		const current = normalizeChannelToggle({ enabled: policy.enabled, enabledChannelIds: policy.enabledChannelIds, disabledChannelIds: policy.disabledChannelIds });
		await putJson(url, change(current), fail);
		return current;
	}
	const url = `/api/servers/${guildId}/settings`;
	const current = readChannelToggle(await getJson<GuildSettings>(url, fail), key);
	await putJson(url, channelToggleColumns(key, change(current)), fail);
	return current;
}

/** The list switch is the server default, the value the feature page's header switch shows. */
function chatScopeSwitch(key: ChatScopeKey, label: string, needsSites = false): FeatureSwitchDef {
	return {
		label,
		isOn: (f) => f[key]?.enabled ?? null,
		direct: {
			path: key === "ai" ? "/ai" : "/settings",
			canWrite: (f, next) => {
				const data = f[key];
				if (!data) return false;
				return !next || !needsSites || ("siteCount" in data && data.siteCount > 0);
			},
			patch: (f, next) => {
				const data = f[key];
				if (!data) return f;
				return { ...f, [key]: { ...data, enabled: next, ...(next ? { enabledChannelCount: 0 } : { disabledChannelCount: 0 }) } };
			},
			write: (guildId, next) => writeChannelDefault(guildId, key, next, label),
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
			path: "/birthday",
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
	security: {
		label: "보안",
		isOn: (f) => (f.security ? f.security.verify || f.security.spam || f.security.invites || f.security.trap : null),
	},
	ai: chatScopeSwitch("ai", "AI 채팅"),
	ticket: {
		label: "티켓",
		isOn: (f) => f.ticket?.enabled ?? null,
		direct: {
			path: "/ticket",
			canWrite: (f) => f.ticket !== null,
			patch: (f, next) => (f.ticket ? { ...f, ticket: { ...f.ticket, enabled: next } } : f),
			write: (guildId, next) => putJson(`/api/servers/${guildId}/ticket`, { enabled: next }, "티켓 상태를 바꾸지 못했어요."),
		},
	},
	jtc: {
		label: "임시 음성",
		isOn: (f) => f.jtc?.enabled ?? null,
		direct: {
			path: "/settings",
			canWrite: (f, next) => Boolean(f.jtc) && (!next || Boolean(f.jtc?.markerChannelId)),
			patch: (f, next) => (f.jtc ? { ...f, jtc: { ...f.jtc, enabled: next } } : f),
			write: (guildId, next) => putSettings(guildId, { jtcEnabled: next }, "임시 음성"),
		},
	},
	counting: {
		label: "카운팅",
		isOn: (f) => f.counting?.enabled ?? null,
		direct: {
			path: "/settings",
			canWrite: (f, next) => Boolean(f.counting) && (!next || Boolean(f.counting?.channelId)),
			patch: (f, next) => (f.counting ? { ...f, counting: { ...f.counting, enabled: next } } : f),
			write: (guildId, next) => putSettings(guildId, { countingEnabled: next }, "카운팅"),
		},
	},
	flight: chatScopeSwitch("flight", "항공편 조회"),
	"emoji-enlarge": chatScopeSwitch("emojiEnlarge", "이모지 확대"),
	quote: chatScopeSwitch("quote", "메시지 인용"),
	"embed-fix": chatScopeSwitch("embedFix", "임베드 복구", true),
};

export function getFeatureSwitch(key: FeatureKey): FeatureSwitchDef | null {
	return FEATURE_SWITCHES[key] ?? null;
}
