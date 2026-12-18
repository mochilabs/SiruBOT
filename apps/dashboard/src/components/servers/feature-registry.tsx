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
	if (!res.ok) throw await toApiError(res, `${getBotModule(moduleId).label} 모듈 상태 변경 실패`);
}

export const FEATURES: readonly FeatureDef[] = [
	{
		key: "channels",
		label: "채널 권한",
		description: "음악 고정 패널, 기본 음성 채널, DJ 역할",
		icon: Hash,
		group: "general",
	},
	{
		key: "channel-features",
		label: "채널별 기능",
		description: "채널별 AI 채팅·유틸·명령어 활성화",
		icon: ListChecks,
		group: "general",
	},
	{
		key: "command-channels",
		label: "명령어 채널",
		description: "음악·일반 명령어 허용 채널",
		icon: SquareSlash,
		group: "general",
	},
	{
		key: "social",
		label: "소셜 알림",
		description: "방송·영상 업로드 채널 알림",
		icon: Bell,
		group: "general",
	},
	{
		key: "profile",
		label: "봇 프로필",
		description: "서버별 봇 닉네임, 아바타, 테마",
		icon: UserRoundCog,
		group: "general",
	},
	{
		key: "assets",
		label: "에셋",
		description: "인사 카드·커스텀 명령어 이미지 관리",
		icon: Images,
		group: "general",
	},
	{
		key: "music",
		label: "음악 재생",
		description: "볼륨, 반복, 곡 전환, 재생 품질",
		icon: Music,
		group: "music",
		module: "music",
	},
	{
		key: "stats",
		label: "통계",
		description: "서버 재생 기록 및 순위",
		icon: BarChart3,
		group: "music",
		module: "music",
	},
	{
		key: "open-player",
		label: "플레이어 열기",
		description: "웹 재생 및 대기열 제어",
		icon: Play,
		group: "music",
		module: "music",
		href: (guildId) => `/player/${guildId}`,
	},
	{
		key: "welcome",
		label: "환영 메시지",
		description: "입장 시 환영 메시지·카드 전송",
		icon: UserPlus,
		group: "community",
		module: "community",
	},
	{
		key: "goodbye",
		label: "작별 메시지",
		description: "퇴장 시 작별 메시지·카드 전송",
		icon: UserMinus,
		group: "community",
		module: "community",
	},
	{
		key: "role-panels",
		label: "역할 패널",
		description: "버튼·선택 메뉴 기반 셀프 역할 부여",
		icon: ShieldCheck,
		group: "community",
		module: "community",
	},
	{
		key: "ticket",
		label: "티켓",
		description: "비공개 상담 채널 생성 및 관리",
		icon: Ticket,
		group: "community",
		module: "community",
	},
	{
		key: "starboard",
		label: "스타보드",
		description: "인기 메시지 자동 수집 채널",
		icon: Star,
		group: "community",
		module: "community",
	},
	{
		key: "jtc",
		label: "임시 음성",
		description: "입장 시 개인 음성 채널 자동 생성",
		icon: Volume2,
		group: "community",
		module: "community",
	},
	{
		key: "birthday",
		label: "생일 축하",
		description: "지정 시각 생일 축하 카드 전송",
		icon: Cake,
		group: "community",
		module: "community",
	},
	{
		key: "counting",
		label: "카운팅",
		description: "지정 채널 숫자 카운팅",
		icon: ListOrdered,
		group: "community",
		module: "community",
	},
	{
		key: "custom-commands",
		label: "커스텀 명령어",
		description: "서버 전용 명령어 및 응답",
		icon: SquareSlash,
		group: "community",
		module: "community",
	},
	{
		key: "scheduled-messages",
		label: "예약 메시지",
		description: "지정 시각 채널 메시지 자동 전송",
		icon: CalendarClock,
		group: "community",
		module: "community",
	},
	{
		key: "giveaways",
		label: "나눔",
		description: "반응 참여형 추첨 이벤트",
		icon: Gift,
		group: "community",
		module: "community",
	},
	{
		key: "ai",
		label: "AI 채팅",
		description: "봇 멘션 응답 채널 범위",
		icon: Bot,
		group: "ai",
		module: "ai",
	},
	{
		key: "emoji-enlarge",
		label: "이모지 확대",
		description: "단독 커스텀 이모지 확대 표시",
		icon: SmilePlus,
		group: "utility",
		module: "utility",
	},
	{
		key: "quote",
		label: "메시지 인용",
		description: "메시지 링크 카드 인용",
		icon: Quote,
		group: "utility",
		module: "utility",
	},
	{
		key: "embed-fix",
		label: "임베드 복구",
		description: "미리보기 깨짐 링크 자동 복구",
		icon: Link2,
		group: "utility",
		module: "utility",
	},
	{
		key: "flight",
		label: "항공편 조회",
		description: "항공편 코드 감지 시 ✈️ 운항 상태 조회",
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
