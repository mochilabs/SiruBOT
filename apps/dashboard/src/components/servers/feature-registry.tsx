"use client";

import type { BirthdaySettings } from "@sirubot/utils/birthdayCelebration";
import { DEFAULT_GREETINGS, type GreetingKind } from "@sirubot/utils/memberGreeting";
import { type BotModuleId, getBotModule } from "@sirubot/utils/modules";
import {
	BarChart3,
	Bell,
	Bot,
	Cake,
	CalendarClock,
	Gift,
	Hash,
	Images,
	Link2,
	ListOrdered,
	type LucideIcon,
	Music,
	Play,
	Quote,
	ShieldCheck,
	SmilePlus,
	SquareSlash,
	Star,
	Ticket,
	UserMinus,
	UserPlus,
	UserRoundCog,
	Volume2,
} from "lucide-react";

import { toApiError } from "@/lib/api-error";
import type { ServerSummary } from "@/lib/server-summary-schema";
import { fetchWithSessionRetry } from "@/lib/swr";
import type { GreetingPair } from "@/types/member-greeting";

import type { FeatureKey } from "./feature-status";
import { toggleModuleDisabled } from "./module-toggle";
import { SERVER_TAB_GROUP_ORDER, SERVER_TAB_GROUPS, type ServerTabGroup } from "./server-tabs";

export type { FeatureKey };

export interface FeatureToggleContext {
	summary: ServerSummary;
	previousSummary: ServerSummary | null;
	undo: boolean;
}

export interface FeatureToggleDef {
	read: (summary: ServerSummary) => boolean | null;
	write: (guildId: string, next: boolean, context: FeatureToggleContext) => Promise<void>;
	patchSummary: (
		summary: ServerSummary,
		next: boolean,
		previousSummary: ServerSummary | null,
		undo: boolean,
	) => ServerSummary;
	missing?: (summary: ServerSummary) => string | null;
	onCopy: string;
	offCopy: string;
	swrPath?: string;
}

export interface FeatureDef {
	readonly key: FeatureKey;
	readonly label: string;
	readonly description: string;
	readonly icon: LucideIcon;
	readonly group: ServerTabGroup;
	readonly module?: BotModuleId;
	readonly href?: (guildId: string) => string;
	readonly toggle?: FeatureToggleDef;
}

export interface FeatureGroupDef {
	readonly id: ServerTabGroup;
	readonly label: string;
	readonly module?: BotModuleId;
	readonly emptyDescription?: string;
	readonly features: readonly FeatureDef[];
}

type ChatScopeMode = "all" | "channels" | "off";
type ChatScopeSummaryKey = "ai" | "emojiEnlarge" | "quote" | "embedFix";

async function getJson<T>(url: string, fallbackMessage: string): Promise<T> {
	const res = await fetchWithSessionRetry(url, { cache: "no-store" });
	if (!res.ok) throw await toApiError(res, fallbackMessage);
	return (await res.json()) as T;
}

async function sendJson(
	url: string,
	method: "PUT" | "PATCH",
	body: unknown,
	fallbackMessage: string,
): Promise<void> {
	const res = await fetchWithSessionRetry(url, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) throw await toApiError(res, fallbackMessage);
}

export async function writeModuleToggle(
	guildId: string,
	disabledModules: readonly string[],
	moduleId: BotModuleId,
	next: boolean,
): Promise<void> {
	await sendJson(
		`/api/servers/${guildId}/settings`,
		"PUT",
		{ disabledModules: toggleModuleDisabled(disabledModules, moduleId, next) },
		`${getBotModule(moduleId).label} 모듈 상태를 바꾸지 못했어요.`,
	);
}

function resolveChatScopeMode(
	current: { mode: ChatScopeMode; channelCount: number },
	next: boolean,
	previous: { mode: ChatScopeMode } | null | undefined,
	undo: boolean,
): ChatScopeMode {
	if (!next) return "off";
	if (undo && previous && previous.mode !== "off") return previous.mode;
	return current.channelCount > 0 ? "channels" : "all";
}

function createGreetingToggle(kind: GreetingKind, label: string): FeatureToggleDef {
	return {
		read: (summary) => summary.features[kind]?.enabled ?? null,
		missing: (summary) => (summary.features[kind] && !summary.features[kind].channelId ? "켜려면 메시지 채널을 골라 주세요." : null),
		patchSummary: (summary, next) => {
			const current = summary.features[kind];
			if (!current) return summary;
			return {
				...summary,
				features: {
					...summary.features,
					[kind]: { ...current, enabled: next },
				},
			};
		},
		write: async (guildId, next) => {
			const url = `/api/servers/${guildId}/greeting`;
			const pair = await getJson<GreetingPair>(url, "인사 설정을 불러오지 못했어요.");
			const base = pair[kind] ?? DEFAULT_GREETINGS[kind];
			await sendJson(url, "PATCH", { [kind]: { ...base, enabled: next } }, `${label} 설정을 저장하지 못했어요.`);
		},
		onCopy: `${label}를 켰어요.`,
		offCopy: `${label}를 껐어요.`,
		swrPath: "/greeting",
	};
}

function createChatToolToggle(
	summaryKey: Exclude<ChatScopeSummaryKey, "ai">,
	settingField: "emojiEnlargeMode" | "quoteMode" | "embedFixMode",
	label: string,
	particle: "을" | "를",
): FeatureToggleDef {
	return {
		read: (summary) => {
			const current = summary.features[summaryKey];
			return current ? current.mode !== "off" : null;
		},
		patchSummary: (summary, next, previousSummary, undo) => {
			const current = summary.features[summaryKey];
			if (!current) return summary;
			const mode = resolveChatScopeMode(current, next, previousSummary?.features[summaryKey], undo);
			return {
				...summary,
				features: {
					...summary.features,
					[summaryKey]: { ...current, mode },
				},
			};
		},
		write: async (guildId, next, { summary, previousSummary, undo }) => {
			const current = summary.features[summaryKey];
			if (!current) return;
			const mode = resolveChatScopeMode(current, next, previousSummary?.features[summaryKey], undo);
			await sendJson(
				`/api/servers/${guildId}/settings`,
				"PUT",
				{ [settingField]: mode },
				`${label} 설정을 저장하지 못했어요.`,
			);
		},
		onCopy: `${label}${particle} 켰어요.`,
		offCopy: `${label}${particle} 껐어요.`,
		swrPath: "/settings",
	};
}

export const FEATURES: readonly FeatureDef[] = [
	{
		key: "channels",
		label: "채널·권한",
		description: "기본 채널과 채팅 입력 재생, DJ 역할을 설정해요.",
		icon: Hash,
		group: "general",
	},
	{
		key: "social",
		label: "소셜 알림",
		description: "방송과 영상 알림을 디스코드 채널로 받아요.",
		icon: Bell,
		group: "general",
	},
	{
		key: "profile",
		label: "봇 프로필",
		description: "서버별 봇 이름과 사진, 테마를 바꿔요.",
		icon: UserRoundCog,
		group: "general",
	},
	{
		key: "assets",
		label: "에셋",
		description: "인사 카드 등에 쓸 이미지를 올려두고 관리해요.",
		icon: Images,
		group: "general",
	},
	{
		key: "music",
		label: "음악 재생",
		description: "볼륨, 반복, 곡 전환과 재생 품질을 설정해요.",
		icon: Music,
		group: "music",
		module: "music",
	},
	{
		key: "stats",
		label: "통계",
		description: "이 서버의 재생 기록과 순위를 봐요.",
		icon: BarChart3,
		group: "music",
		module: "music",
	},
	{
		key: "open-player",
		label: "플레이어 열기",
		description: "웹에서 재생과 대기열을 바로 조작해요.",
		icon: Play,
		group: "music",
		module: "music",
		href: (guildId) => `/player/${guildId}`,
	},
	{
		key: "welcome",
		label: "환영 메시지",
		description: "멤버가 들어오면 환영 메시지와 카드를 보내요.",
		icon: UserPlus,
		group: "community",
		module: "community",
		toggle: createGreetingToggle("welcome", "환영 메시지"),
	},
	{
		key: "goodbye",
		label: "작별 메시지",
		description: "멤버가 나가면 작별 메시지와 카드를 보내요.",
		icon: UserMinus,
		group: "community",
		module: "community",
		toggle: createGreetingToggle("goodbye", "작별 메시지"),
	},
	{
		key: "role-panels",
		label: "역할 패널",
		description: "버튼과 선택 메뉴로 역할을 스스로 받게 해요.",
		icon: ShieldCheck,
		group: "community",
		module: "community",
	},
	{
		key: "ticket",
		label: "티켓",
		description: "비공개 상담 채널을 열고 스태프가 관리해요.",
		icon: Ticket,
		group: "community",
		module: "community",
		toggle: {
			read: (summary) => summary.features.ticket?.enabled ?? null,
			patchSummary: (summary, next) => {
				const current = summary.features.ticket;
				if (!current) return summary;
				return {
					...summary,
					features: {
						...summary.features,
						ticket: { ...current, enabled: next },
					},
				};
			},
			write: async (guildId, next) => {
				await sendJson(`/api/servers/${guildId}/ticket`, "PUT", { enabled: next }, "티켓 설정을 저장하지 못했어요.");
			},
			onCopy: "티켓을 켰어요.",
			offCopy: "티켓을 껐어요.",
			swrPath: "/ticket",
		},
	},
	{
		key: "starboard",
		label: "스타보드",
		description: "반응이 많이 달린 메시지를 스타보드 채널에 모아요.",
		icon: Star,
		group: "community",
		module: "community",
		toggle: {
			read: (summary) => {
				const current = summary.features.starboard;
				return current ? current.channelId !== null : null;
			},
			missing: (summary) => (summary.features.starboard && !summary.features.starboard.channelId ? "켜려면 스타보드 채널을 골라 주세요." : null),
			patchSummary: (summary, next, previousSummary) => {
				const current = summary.features.starboard;
				if (!current) return summary;
				return {
					...summary,
					features: {
						...summary.features,
						starboard: {
							...current,
							channelId: next ? (previousSummary?.features.starboard?.channelId ?? current.channelId) : null,
						},
					},
				};
			},
			write: async (guildId, next, { previousSummary }) => {
				const channelId = next ? (previousSummary?.features.starboard?.channelId ?? null) : null;
				await sendJson(`/api/servers/${guildId}/starboard`, "PUT", { channelId }, "스타보드 설정을 저장하지 못했어요.");
			},
			onCopy: "스타보드를 켰어요.",
			offCopy: "스타보드를 껐어요.",
			swrPath: "/starboard",
		},
	},
	{
		key: "jtc",
		label: "임시 음성",
		description: "마커 채널에 들어가면 개인 음성방을 만들어 줘요.",
		icon: Volume2,
		group: "community",
		module: "community",
		toggle: {
			read: (summary) => summary.features.jtc?.enabled ?? null,
			missing: (summary) => (summary.features.jtc && !summary.features.jtc.markerChannelId ? "켜려면 임시방을 만들 카테고리를 골라 주세요." : null),
			patchSummary: (summary, next) => {
				const current = summary.features.jtc;
				if (!current) return summary;
				return {
					...summary,
					features: {
						...summary.features,
						jtc: { ...current, enabled: next },
					},
				};
			},
			write: async (guildId, next) => {
				await sendJson(`/api/servers/${guildId}/settings`, "PUT", { jtcEnabled: next }, "임시 음성 설정을 저장하지 못했어요.");
			},
			onCopy: "임시 음성을 켰어요.",
			offCopy: "임시 음성을 껐어요.",
			swrPath: "/settings",
		},
	},
	{
		key: "birthday",
		label: "생일 축하",
		description: "생일인 멤버를 매일 정해진 시각에 카드로 축하해요.",
		icon: Cake,
		group: "community",
		module: "community",
		toggle: {
			read: (summary) => summary.features.birthday?.enabled ?? null,
			missing: (summary) => (summary.features.birthday && !summary.features.birthday.channelId ? "켜려면 메시지 채널을 골라 주세요." : null),
			patchSummary: (summary, next) => {
				const current = summary.features.birthday;
				if (!current) return summary;
				return {
					...summary,
					features: {
						...summary.features,
						birthday: { ...current, enabled: next },
					},
				};
			},
			write: async (guildId, next) => {
				const url = `/api/servers/${guildId}/birthday`;
				const current = await getJson<BirthdaySettings>(url, "생일 축하 설정을 불러오지 못했어요.");
				await sendJson(
					url,
					"PUT",
					{ card: { ...current.card, enabled: next }, sendTime: current.sendTime, roleId: current.roleId },
					"생일 축하 설정을 저장하지 못했어요.",
				);
			},
			onCopy: "생일 축하를 켰어요.",
			offCopy: "생일 축하를 껐어요.",
			swrPath: "/birthday",
		},
	},
	{
		key: "counting",
		label: "카운팅",
		description: "지정 채널에서 멤버들이 숫자를 순서대로 세요.",
		icon: ListOrdered,
		group: "community",
		module: "community",
		toggle: {
			read: (summary) => summary.features.counting?.enabled ?? null,
			missing: (summary) => (summary.features.counting && !summary.features.counting.channelId ? "켜려면 카운팅할 채널을 골라 주세요." : null),
			patchSummary: (summary, next) => {
				const current = summary.features.counting;
				if (!current) return summary;
				return {
					...summary,
					features: {
						...summary.features,
						counting: { ...current, enabled: next },
					},
				};
			},
			write: async (guildId, next) => {
				await sendJson(`/api/servers/${guildId}/settings`, "PUT", { countingEnabled: next }, "카운팅 설정을 저장하지 못했어요.");
			},
			onCopy: "카운팅을 켰어요.",
			offCopy: "카운팅을 껐어요.",
			swrPath: "/settings",
		},
	},
	{
		key: "custom-commands",
		label: "커스텀 명령어",
		description: "서버만의 명령어와 응답을 만들어요.",
		icon: SquareSlash,
		group: "community",
		module: "community",
	},
	{
		key: "scheduled-messages",
		label: "예약 메시지",
		description: "정해진 시각에 채널로 메시지를 보내요.",
		icon: CalendarClock,
		group: "community",
		module: "community",
	},
	{
		key: "giveaways",
		label: "나눔",
		description: "반응으로 참여하는 추첨 이벤트를 열어요.",
		icon: Gift,
		group: "community",
		module: "community",
	},
	{
		key: "ai",
		label: "AI 채팅",
		description: "멘션하면 대답할 채널 범위를 관리해요.",
		icon: Bot,
		group: "ai",
		module: "ai",
		toggle: {
			read: (summary) => {
				const current = summary.features.ai;
				return current ? current.mode !== "off" : null;
			},
			patchSummary: (summary, next, previousSummary, undo) => {
				const current = summary.features.ai;
				if (!current) return summary;
				const mode = resolveChatScopeMode(current, next, previousSummary?.features.ai, undo);
				return {
					...summary,
					features: {
						...summary.features,
						ai: { ...current, mode },
					},
				};
			},
			write: async (guildId, next, { summary, previousSummary, undo }) => {
				const current = summary.features.ai;
				if (!current) return;
				const mode = resolveChatScopeMode(current, next, previousSummary?.features.ai, undo);
				await sendJson(`/api/servers/${guildId}/ai`, "PUT", { mode }, "AI 설정을 저장하지 못했어요.");
			},
			onCopy: "AI 채팅을 켰어요.",
			offCopy: "AI 채팅을 껐어요.",
			swrPath: "/ai",
		},
	},
	{
		key: "emoji-enlarge",
		label: "이모지 확대",
		description: "커스텀 이모지만으로 보낸 메시지를 크게 보여줘요.",
		icon: SmilePlus,
		group: "utility",
		module: "utility",
		toggle: createChatToolToggle("emojiEnlarge", "emojiEnlargeMode", "이모지 확대", "를"),
	},
	{
		key: "quote",
		label: "메시지 인용",
		description: "디스코드 메시지 링크를 카드로 인용해요.",
		icon: Quote,
		group: "utility",
		module: "utility",
		toggle: createChatToolToggle("quote", "quoteMode", "메시지 인용", "을"),
	},
	{
		key: "embed-fix",
		label: "임베드 복구",
		description: "미리보기가 깨지는 링크를 고쳐서 다시 보내줘요.",
		icon: Link2,
		group: "utility",
		module: "utility",
		toggle: createChatToolToggle("embedFix", "embedFixMode", "임베드 복구", "를"),
	},
];

export const FEATURE_MAP: ReadonlyMap<FeatureKey, FeatureDef> = new Map(
	FEATURES.map((feature) => [feature.key, feature]),
);

export function getFeature(key: FeatureKey): FeatureDef {
	const found = FEATURE_MAP.get(key);
	if (!found) throw new Error(`Unknown feature: ${key}`);
	return found;
}

export const FEATURE_GROUPS: readonly FeatureGroupDef[] = SERVER_TAB_GROUP_ORDER.map((id) => {
	const features = FEATURES.filter((feature) => feature.group === id);
	if (id === "general") {
		return { id, label: SERVER_TAB_GROUPS[id], features };
	}
	const mod = getBotModule(id);
	return {
		id,
		label: mod.label,
		module: mod.id,
		emptyDescription: features.length === 0 ? mod.description : undefined,
		features,
	};
});

export function FeatureIcon({
	feature,
	size = 16,
	className,
}: {
	feature: Pick<FeatureDef, "icon">;
	size?: number;
	className?: string;
}) {
	const Icon = feature.icon;
	return <Icon size={size} aria-hidden className={className} />;
}
