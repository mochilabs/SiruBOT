import { type BotModuleId, getBotModule } from "@sirubot/utils/modules";

export const SERVER_TAB_GROUP_ORDER = ["general", "music", "community", "ai", "utility", "fun"] as const;
export type ServerTabGroup = (typeof SERVER_TAB_GROUP_ORDER)[number];

export const SERVER_TAB_GROUPS: Readonly<Record<ServerTabGroup, string>> = {
	general: "기본",
	music: getBotModule("music").label,
	community: getBotModule("community").label,
	ai: getBotModule("ai").label,
	utility: getBotModule("utility").label,
	fun: getBotModule("fun").label,
};

export const SERVER_TABS = [
	{ key: "home", label: "기능 목록", group: "general" },
	{ key: "channel-features", label: "채널별 기능", group: "general" },
	{ key: "command-channels", label: "명령어 채널", group: "general" },
	{ key: "security", label: "보안", group: "general", module: "security" },
	{ key: "social", label: "소셜 알림", group: "general" },
	{ key: "profile", label: "봇 프로필", group: "general" },
	{ key: "assets", label: "에셋", group: "general" },
	{ key: "music", label: "음악 재생", group: "music", module: "music" },
	{ key: "channels", label: "음악 채널·DJ", group: "music", module: "music" },
	{ key: "stats", label: "통계", group: "music", module: "music" },
	{ key: "welcome", label: "환영 메시지", group: "community", module: "community" },
	{ key: "goodbye", label: "작별 메시지", group: "community", module: "community" },
	{ key: "birthday", label: "생일 축하", group: "community", module: "community" },
	{ key: "role-panels", label: "역할 패널", group: "community", module: "community" },
	{ key: "ticket", label: "티켓", group: "community", module: "community" },
	{ key: "jtc", label: "임시 음성", group: "community", module: "community" },
	{ key: "scheduled-messages", label: "예약 메시지", group: "community", module: "community" },
	{ key: "starboard", label: "스타보드", group: "community", module: "community" },
	{ key: "counting", label: "카운팅", group: "community", module: "community" },
	{ key: "giveaways", label: "나눔", group: "community", module: "community" },
	{ key: "custom-commands", label: "커스텀 명령어", group: "community", module: "community" },
	{ key: "ai", label: "AI 채팅", group: "ai", module: "ai" },
	{ key: "emoji-enlarge", label: "이모지 확대", group: "utility", module: "utility" },
	{ key: "quote", label: "메시지 인용", group: "utility", module: "utility" },
	{ key: "embed-fix", label: "임베드 복구", group: "utility", module: "utility" },
	{ key: "flight", label: "항공편 조회", group: "utility", module: "utility" },
] as const;

export type ServerTabKey = (typeof SERVER_TABS)[number]["key"];

export const DEFAULT_SERVER_TAB: ServerTabKey = "home";

export const LEGACY_TAB_ALIASES: Readonly<Record<string, ServerTabKey>> = {
	overview: "home",
	modules: "home",
	mixer: "music",
	greeting: "welcome",
	"chat-tools": "emoji-enlarge",
};

const TAB_KEYS = new Set<string>(SERVER_TABS.map((item) => item.key));
const ALIAS_MAP = new Map<string, ServerTabKey>(Object.entries(LEGACY_TAB_ALIASES));
const TAB_MODULES = new Map<ServerTabKey, BotModuleId>(
	SERVER_TABS.flatMap((item) => ("module" in item ? [[item.key, item.module] as const] : [])),
);

export function resolveServerTab(value: string | null | undefined): ServerTabKey {
	if (!value) return DEFAULT_SERVER_TAB;
	const normalized = ALIAS_MAP.get(value) ?? value;
	return TAB_KEYS.has(normalized) ? (normalized as ServerTabKey) : DEFAULT_SERVER_TAB;
}

export function getTabModule(key: ServerTabKey): BotModuleId | null {
	return TAB_MODULES.get(key) ?? null;
}
