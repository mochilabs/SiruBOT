"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import {
	CalendarCheck,
	Check,
	ChevronDown,
	Clock,
	CloudSun,
	Dices,
	Gift,
	Hash,
	ListMusic,
	Plus,
	SkipForward,
	Star,
	Ticket,
	Volume2,
} from "lucide-react";

import { ArrowCtaIcon } from "@/components/home/cta-icons";
import { SiruIcon } from "@/components/home/siru-icon";
import type { SiruIconName } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

interface ShowcaseCardItem {
	id: string;
	title: string;
	description: string;
	visual: ReactNode;
}

interface FeatureGroup {
	icon: SiruIconName;
	name: string;
	features: readonly string[];
}

const FEATURE_GROUPS: readonly FeatureGroup[] = [
	{
		icon: "headphone",
		name: "음악",
		features: [
			"웹 실시간 플레이어",
			"오토믹스와 크로스페이드",
			"10밴드 EQ와 오디오 필터",
			"싱크 가사",
			"추천곡 자동재생",
			"스폰서 구간 건너뛰기",
			"플레이리스트와 즐겨찾기",
			"채팅 TTS",
		],
	},
	{
		icon: "dashboard",
		name: "서버 운영",
		features: [
			"웹 대시보드와 통계",
			"역할 패널",
			"문의 티켓",
			"임시 음성 채널",
			"입장·퇴장 환영 카드",
			"예약 메시지",
			"커스텀 명령어",
			"서버별 봇 프로필",
		],
	},
	{
		icon: "speech",
		name: "AI와 소식",
		features: [
			"AI 대화",
			"대화 기억",
			"AI 도구 실행",
			"생방송과 새 영상 알림",
			"날씨",
			"택배 조회",
			"별자리 운세",
			"프로필 카드",
		],
	},
	{
		icon: "gamepad",
		name: "커뮤니티와 놀이",
		features: [
			"추첨 이벤트",
			"스타보드",
			"생일 알림",
			"출석 체크",
			"숫자 세기",
			"주사위와 가위바위보",
			"숫자 맞히기",
			"이모지 만들기",
		],
	},
];

const FEATURE_COUNT = FEATURE_GROUPS.reduce((sum, group) => sum + group.features.length, 0);

function RoleTicketStage() {
	return (
		<div>
			<div className="flex items-center gap-1.5 text-2xs font-semibold text-muted-foreground">
				<Hash className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
				<span>역할-안내</span>
			</div>
			<div className="mt-3 flex flex-wrap gap-1.5">
				<span className="inline-flex items-center gap-1 rounded-control-inner bg-primary-control px-2.5 py-1 text-2xs font-semibold text-primary-control-text">
					<Check className="h-3 w-3" aria-hidden="true" />
					게임
				</span>
				<span className="inline-flex items-center rounded-control-inner bg-surface-3 px-2.5 py-1 text-2xs font-semibold text-foreground">음악</span>
				<span className="inline-flex items-center rounded-control-inner bg-surface-3 px-2.5 py-1 text-2xs font-semibold text-foreground">공지 알림</span>
			</div>
			<div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3">
				<span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
					<Ticket className="h-3.5 w-3.5 text-success" aria-hidden="true" />
					티켓 #0012
				</span>
				<span className="text-2xs font-semibold text-muted-foreground">열림</span>
			</div>
		</div>
	);
}

function DashboardSettingsStage() {
	return (
		<div className="space-y-3">
			<div>
				<div className="flex items-center justify-between text-xs">
					<span className="font-semibold text-foreground">기본 볼륨</span>
					<span className="font-semibold tabular-nums text-foreground">80%</span>
				</div>
				<div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
					<div className="h-full w-4/5 rounded-full bg-primary-control" />
				</div>
			</div>
			<div className="flex items-center justify-between border-t border-border-subtle pt-3 text-xs">
				<span className="font-semibold text-foreground">반복 모드</span>
				<span className="font-semibold text-muted-foreground">전체</span>
			</div>
			<div className="flex items-center justify-between border-t border-border-subtle pt-3 text-xs">
				<span className="font-semibold text-foreground">관련곡 추가</span>
				<span className="inline-flex h-4 w-7 items-center justify-end rounded-full bg-primary-control p-0.5" role="img" aria-label="켜짐">
					<span className="h-3 w-3 rounded-full bg-switch-thumb" />
				</span>
			</div>
		</div>
	);
}

function TempVoiceStage() {
	return (
		<div>
			<p className="text-2xs font-semibold text-muted-foreground">음성 채널</p>
			<div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
				<Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
				<span>방 만들기</span>
			</div>
			<div className="mt-3 flex items-center justify-between border-t border-border-subtle pt-3">
				<span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
					<Volume2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
					서름님의 방
				</span>
				<span className="text-2xs font-semibold tabular-nums text-muted-foreground">3명</span>
			</div>
			<p className="mt-3 text-2xs font-medium text-muted-foreground">모두 퇴장하면 빈 방은 자동 삭제돼요</p>
		</div>
	);
}

const LIFE_COMMANDS = [
	{ icon: CalendarCheck, command: "/출석", result: "12일 연속" },
	{ icon: Dices, command: "/주사위", result: "3 + 5 = 8" },
	{ icon: CloudSun, command: "/날씨", result: "서울 18°C" },
	{ icon: Star, command: "/운세", result: "별자리" },
] as const;

function MiniGamesLifeStage() {
	return (
		<ul className="divide-y divide-border-subtle">
			{LIFE_COMMANDS.map(({ icon: Icon, command, result }) => (
				<li key={command} className="flex items-center justify-between py-2 text-xs">
					<span className="flex items-center gap-1.5 font-semibold text-muted-foreground">
						<Icon className="h-3.5 w-3.5" aria-hidden="true" />
						{command}
					</span>
					<span className="font-semibold tabular-nums text-foreground">{result}</span>
				</li>
			))}
		</ul>
	);
}

function AutoplaySponsorStage() {
	return (
		<div>
			<div className="flex items-center justify-between gap-2 text-2xs">
				<span className="inline-flex items-center gap-1 font-semibold text-foreground">
					<SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
					스폰서 구간 자동 스킵
				</span>
				<span className="font-medium tabular-nums text-muted-foreground">01:42 / 03:28</span>
			</div>
			<div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-3">
				<div className="absolute inset-y-0 left-0 w-[34%] bg-primary-control" />
				<div className="absolute inset-y-0 left-[34%] w-[18%] bg-warning/75" />
				<div className="absolute inset-y-0 left-[52%] w-[14%] bg-primary-control" />
			</div>
			<div className="mt-4 flex items-center gap-2 border-t border-border-subtle pt-3">
				<ListMusic className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
				<div className="min-w-0">
					<p className="text-2xs font-medium text-muted-foreground">다음 추천곡 자동 대기</p>
					<p className="truncate text-xs font-semibold text-foreground">밤하늘 플레이리스트</p>
				</div>
			</div>
		</div>
	);
}

function GiveawayScheduledStage() {
	return (
		<div>
			<p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
				<Gift className="h-3.5 w-3.5 shrink-0 text-primary-text" aria-hidden="true" />
				<span className="truncate">주말 기프티콘 추첨</span>
			</p>
			<p className="mt-1 text-2xs font-medium tabular-nums text-muted-foreground">참여 24명 · 마감 2시간 전</p>
			<div className="mt-4 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
				<span className="inline-flex items-center gap-1 text-2xs font-medium text-muted-foreground">
					<Clock className="h-3.5 w-3.5" aria-hidden="true" />
					예약 메시지 등록됨
				</span>
				<span className="inline-flex items-center gap-1 text-2xs font-semibold tabular-nums text-foreground">
					<Star className="h-3 w-3 fill-warning text-warning" aria-hidden="true" />
					12
				</span>
			</div>
		</div>
	);
}

const SHOWCASE_CARDS: readonly ShowcaseCardItem[] = [
	{
		id: "role-ticket",
		title: "역할 패널과 문의 티켓",
		description: "버튼 한 번으로 원하는 역할을 직접 고르고, 운영진과 비공개 문의 티켓을 바로 열어요.",
		visual: <RoleTicketStage />,
	},
	{
		id: "dashboard-settings",
		title: "웹 대시보드 실시간 설정",
		description: "기본 볼륨, 반복 모드, 관련곡 자동 추가까지 웹에서 바꾸면 서버에 바로 반영돼요.",
		visual: <DashboardSettingsStage />,
	},
	{
		id: "temp-voice",
		title: "임시 음성 채널 자동 생성",
		description: "전용 채널에 들어가면 나만의 음성 방이 열리고, 모두가 나가면 빈 방이 자동 정리돼요.",
		visual: <TempVoiceStage />,
	},
	{
		id: "games-life",
		title: "출석, 미니게임, 생활 도구",
		description: "매일 출석 기록을 쌓고 주사위, 날씨, 별자리 운세까지 채팅방에서 가볍게 즐겨요.",
		visual: <MiniGamesLifeStage />,
	},
	{
		id: "autoplay-sponsor",
		title: "추천곡 자동재생과 스폰서 스킵",
		description: "재생 목록이 끝나도 분위기에 맞는 곡을 이어 틀고, 영상 속 스폰서 구간은 알아서 넘겨요.",
		visual: <AutoplaySponsorStage />,
	},
	{
		id: "giveaway-starboard",
		title: "예약 메시지, 추첨, 스타보드",
		description: "정해진 시각에 공지를 올리고, 버튼 추첨 이벤트와 스타보드로 서버 명장면을 모아둬요.",
		visual: <GiveawayScheduledStage />,
	},
];

function ShowcaseGrid() {
	return (
		<div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
			{SHOWCASE_CARDS.map((card) => (
				<article key={card.id} className="flex flex-col rounded-card bg-surface-1 p-5 ring-1 ring-border-subtle">
					<div className="flex h-40 flex-col justify-center">{card.visual}</div>
					<h3 className="mt-5 break-keep text-base font-semibold text-foreground">{card.title}</h3>
					<p className="mt-2 break-keep text-sm font-medium leading-relaxed text-muted-foreground">{card.description}</p>
				</article>
			))}
		</div>
	);
}

function FeatureDirectory() {
	const [openGroup, setOpenGroup] = useState<string | null>(null);

	return (
		<div className="mt-16 border-t border-border-subtle pt-10">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<h3 className="break-keep text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">시루가 할 수 있는 모든 기능</h3>
					<p className="mt-2 break-keep text-sm font-medium text-muted-foreground">기능 {FEATURE_COUNT}가지를 분야별로 모았어요.</p>
				</div>
				<Link
					href="/servers"
					className="group/cta inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-control text-sm font-semibold text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:self-auto"
				>
					웹 대시보드에서 전체 설정 보기
					<ArrowCtaIcon />
				</Link>
			</div>
			<div className="mt-8 grid grid-cols-1 gap-x-8 sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-4">
				{FEATURE_GROUPS.map((group) => {
					const isOpen = openGroup === group.name;
					return (
						<div key={group.name} className="border-b border-border-subtle sm:border-0">
							<button
								type="button"
								aria-expanded={isOpen}
								onClick={() => setOpenGroup(isOpen ? null : group.name)}
								className="flex w-full cursor-pointer items-center gap-2.5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 sm:pointer-events-none sm:py-0"
							>
								<SiruIcon name={group.icon} size={18} />
								<span className="flex-1 text-base font-semibold text-foreground">{group.name}</span>
								<span className="text-xs tabular-nums text-muted-foreground sm:hidden">{group.features.length}</span>
								<ChevronDown size={16} aria-hidden className={cn("text-muted-foreground transition-transform duration-fast sm:hidden", isOpen && "rotate-180")} />
							</button>
							<ul className={cn("space-y-2 pb-4 pl-7 sm:mt-4 sm:block sm:pb-0", isOpen ? "block" : "hidden")}>
								{group.features.map((feature) => (
									<li key={feature} className="break-keep text-sm font-medium text-muted-foreground">
										{feature}
									</li>
								))}
							</ul>
						</div>
					);
				})}
			</div>
		</div>
	);
}

export function FeatureShowcaseSection() {
	return (
		<section className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
				<h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl">음악 그 이상, 서버 운영까지</h2>
				<p className="mt-3 max-w-2xl break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
					봇을 여러 개 초대할 필요 없어요. 역할 관리, 문의 티켓, 임시 음성 채널, 커뮤니티 놀이까지 한 곳에서 다뤄요.
				</p>
				<ShowcaseGrid />
				<FeatureDirectory />
			</div>
		</section>
	);
}
