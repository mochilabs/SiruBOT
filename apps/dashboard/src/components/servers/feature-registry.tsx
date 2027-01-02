"use client";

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
	ListChecks,
	ListOrdered,
	type LucideIcon,
	Music,
	Plane,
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
import { fetchWithSessionRetry } from "@/lib/swr";

import type { FeatureKey } from "./feature-status";
import { toggleModuleDisabled } from "./module-toggle";
import { SERVER_TAB_GROUP_ORDER, SERVER_TAB_GROUPS, type ServerTabGroup } from "./server-tabs";

export type { FeatureKey };

export interface FeatureDef {
	readonly key: FeatureKey;
	readonly label: string;
	readonly description: string;
	readonly icon: LucideIcon;
	readonly group: ServerTabGroup;
	readonly subgroup?: string;
	readonly module?: BotModuleId;
	readonly href?: (guildId: string) => string;
}

export interface FeatureGroupDef {
	readonly id: ServerTabGroup;
	readonly label: string;
	readonly module?: BotModuleId;
	readonly emptyDescription?: string;
	readonly features: readonly FeatureDef[];
}

export async function writeModuleToggle(
	guildId: string,
	disabledModules: readonly string[],
	moduleId: BotModuleId,
	next: boolean,
): Promise<void> {
	const res = await fetchWithSessionRetry(`/api/servers/${guildId}/settings`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ disabledModules: toggleModuleDisabled(disabledModules, moduleId, next) }),
	});
	if (!res.ok) throw await toApiError(res, `${getBotModule(moduleId).label} 모듈 상태를 바꾸지 못했어요.`);
}

export const FEATURES: readonly FeatureDef[] = [
	{
		key: "channel-features",
		label: "채널별 기능",
		description: "채널마다 AI 채팅, 채팅 유틸, 명령어가 동작하는지 보고 바꿔요.",
		icon: ListChecks,
		group: "general",
	},
	{
		key: "command-channels",
		label: "명령어 채널",
		description: "음악 명령어와 그 밖의 명령어를 쓸 수 있는 채널을 정해요.",
		icon: SquareSlash,
		group: "general",
	},
	{
		key: "security",
		label: "보안",
		description: "새 멤버를 확인하고, 도배와 스팸 계정을 막아요.",
		icon: ShieldCheck,
		group: "general",
		module: "security",
	},
	{
		key: "social",
		label: "소셜 알림",
		description: "방송과 영상 알림을 Discord 채널로 받아요.",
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
		key: "channels",
		label: "음악 채널·DJ",
		description: "음악 고정 패널 채널과 기본 음성 채널, DJ 역할을 설정해요.",
		icon: Hash,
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
		subgroup: "멤버 맞이",
		module: "community",
	},
	{
		key: "goodbye",
		label: "작별 메시지",
		description: "멤버가 나가면 작별 메시지와 카드를 보내요.",
		icon: UserMinus,
		group: "community",
		subgroup: "멤버 맞이",
		module: "community",
	},
	{
		key: "birthday",
		label: "생일 축하",
		description: "생일인 멤버를 매일 정해진 시각에 카드로 축하해요.",
		icon: Cake,
		group: "community",
		subgroup: "멤버 맞이",
		module: "community",
	},
	{
		key: "role-panels",
		label: "역할 패널",
		description: "버튼과 선택 메뉴로 역할을 스스로 받게 해요.",
		icon: ShieldCheck,
		group: "community",
		subgroup: "서버 운영",
		module: "community",
	},
	{
		key: "ticket",
		label: "티켓",
		description: "비공개 상담 채널을 열고 스태프가 관리해요.",
		icon: Ticket,
		group: "community",
		subgroup: "서버 운영",
		module: "community",
	},
	{
		key: "jtc",
		label: "임시 음성",
		description: "입장용 채널에 들어가면 개인 음성방을 만들어 줘요.",
		icon: Volume2,
		group: "community",
		subgroup: "서버 운영",
		module: "community",
	},
	{
		key: "scheduled-messages",
		label: "예약 메시지",
		description: "정해진 시각에 채널로 메시지를 보내요.",
		icon: CalendarClock,
		group: "community",
		subgroup: "서버 운영",
		module: "community",
	},
	{
		key: "starboard",
		label: "스타보드",
		description: "반응이 많이 달린 메시지를 스타보드 채널에 모아요.",
		icon: Star,
		group: "community",
		subgroup: "참여",
		module: "community",
	},
	{
		key: "counting",
		label: "카운팅",
		description: "지정 채널에서 멤버들이 숫자를 순서대로 세요.",
		icon: ListOrdered,
		group: "community",
		subgroup: "참여",
		module: "community",
	},
	{
		key: "giveaways",
		label: "나눔",
		description: "반응으로 참여하는 추첨 이벤트를 열어요.",
		icon: Gift,
		group: "community",
		subgroup: "참여",
		module: "community",
	},
	{
		key: "custom-commands",
		label: "커스텀 명령어",
		description: "서버만의 명령어와 응답을 만들어요.",
		icon: SquareSlash,
		group: "community",
		subgroup: "참여",
		module: "community",
	},
	{
		key: "ai",
		label: "AI 채팅",
		description: "멘션하면 대답할 채널 범위를 관리해요.",
		icon: Bot,
		group: "ai",
		module: "ai",
	},
	{
		key: "emoji-enlarge",
		label: "이모지 확대",
		description: "커스텀 이모지만으로 보낸 메시지를 크게 보여줘요.",
		icon: SmilePlus,
		group: "utility",
		module: "utility",
	},
	{
		key: "quote",
		label: "메시지 인용",
		description: "Discord 메시지 링크를 카드로 인용해요.",
		icon: Quote,
		group: "utility",
		module: "utility",
	},
	{
		key: "embed-fix",
		label: "임베드 복구",
		description: "미리보기가 깨지는 링크를 고쳐서 다시 보내줘요.",
		icon: Link2,
		group: "utility",
		module: "utility",
	},
	{
		key: "flight",
		label: "항공편 조회",
		description: "채팅에 항공편 코드가 있으면 ✈️ 반응으로 운항 상태를 보여줘요.",
		icon: Plane,
		group: "utility",
		module: "utility",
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
