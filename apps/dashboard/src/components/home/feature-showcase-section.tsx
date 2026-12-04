"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { m, useReducedMotion } from "framer-motion";
import {
	ArrowUpRight,
	CalendarCheck,
	Check,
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

import { SiruIcon } from "@/components/home/siru-icon";
import { motionBase } from "@/components/motion/durations";
import type { SiruIconName } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

interface ShowcaseCardItem {
	id: string;
	title: string;
	description: string;
	commands: readonly string[];
	visual: ReactNode;
}

type FeatureGroupName = "전체" | "음악" | "서버 운영" | "AI · 소식" | "커뮤니티 · 놀이";

interface FeatureGroup {
	icon: SiruIconName;
	name: Exclude<FeatureGroupName, "전체">;
	features: readonly string[];
}

const FEATURE_GROUPS: readonly FeatureGroup[] = [
	{
		icon: "headphone",
		name: "음악",
		features: [
			"웹 실시간 플레이어",
			"오토믹스 · 크로스페이드",
			"10밴드 EQ · 오디오 필터",
			"싱크 가사",
			"추천곡 자동재생",
			"스폰서 구간 건너뛰기",
			"플레이리스트 · 즐겨찾기",
			"채팅 TTS",
		],
	},
	{
		icon: "dashboard",
		name: "서버 운영",
		features: [
			"웹 대시보드 · 통계",
			"역할 패널",
			"문의 티켓",
			"임시 음성 채널",
			"입장 · 퇴장 환영 카드",
			"예약 메시지",
			"커스텀 명령어",
			"서버별 봇 프로필",
		],
	},
	{
		icon: "speech",
		name: "AI · 소식",
		features: [
			"AI 대화",
			"대화 기억",
			"AI 도구 실행",
			"생방송 · 새 영상 알림",
			"날씨",
			"택배 조회",
			"별자리 운세",
			"프로필 카드",
		],
	},
	{
		icon: "gamepad",
		name: "커뮤니티 · 놀이",
		features: [
			"추첨 이벤트",
			"스타보드",
			"생일 알림",
			"출석 체크",
			"숫자 세기",
			"주사위 · 가위바위보",
			"숫자 맞히기",
			"이모지 만들기",
		],
	},
];

const ALL_FEATURES = FEATURE_GROUPS.flatMap((group) =>
	group.features.map((label) => ({
		group: group.name,
		label,
	})),
);

function RoleTicketStage() {
	return (
		<div className="rounded-control border border-border-subtle bg-discord-embed p-3 shadow-sm">
			<div className="flex items-center gap-1.5 text-2xs font-semibold text-discord-text-muted">
				<Hash className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
				<span>역할-안내</span>
			</div>
			<div className="mt-2 flex flex-wrap gap-1.5">
				<span className="inline-flex items-center gap-1 rounded-control-inner bg-primary-control px-2.5 py-1 text-2xs font-bold text-primary-control-text">
					<Check className="h-3 w-3" aria-hidden="true" />
					게임
				</span>
				<span className="inline-flex items-center rounded-control-inner border border-discord-btn-active bg-discord-bg px-2.5 py-1 text-2xs font-semibold text-discord-text">
					음악
				</span>
				<span className="inline-flex items-center rounded-control-inner border border-discord-btn-active bg-discord-bg px-2.5 py-1 text-2xs font-semibold text-discord-text">
					공지 알림
				</span>
			</div>
			<div className="mt-2.5 flex items-center justify-between rounded-control-inner border border-discord-btn-active bg-discord-bg px-2.5 py-1.5">
				<span className="flex items-center gap-1.5 text-xs font-semibold text-discord-text">
					<Ticket className="h-3.5 w-3.5 text-success" aria-hidden="true" />
					티켓 #0012
				</span>
				<span className="rounded-full bg-success/15 px-2 py-0.5 text-2xs font-semibold text-success">열림</span>
			</div>
		</div>
	);
}

function DashboardSettingsStage() {
	return (
		<div className="space-y-2.5 rounded-control border border-border-subtle bg-surface-1 p-3 shadow-sm">
			<div>
				<div className="flex items-center justify-between text-xs">
					<span className="font-semibold text-foreground">기본 볼륨</span>
					<span className="font-bold tabular-nums text-primary-text">80%</span>
				</div>
				<div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
					<div className="h-full w-4/5 rounded-full bg-primary-control" />
				</div>
			</div>
			<div className="flex items-center justify-between border-t border-border-subtle pt-2 text-xs">
				<span className="font-semibold text-foreground">반복 모드</span>
				<span className="rounded-control-inner bg-surface-2 px-2 py-0.5 text-2xs font-semibold text-foreground">전체</span>
			</div>
			<div className="flex items-center justify-between border-t border-border-subtle pt-2 text-xs">
				<span className="font-semibold text-foreground">관련곡 추가</span>
				<span className="inline-flex items-center gap-1.5">
					<span className="text-2xs font-bold text-primary-text">ON</span>
					<span className="inline-flex h-4 w-7 items-center justify-end rounded-full bg-primary-control p-0.5" aria-hidden="true">
						<span className="h-3 w-3 rounded-full bg-switch-thumb" />
					</span>
				</span>
			</div>
		</div>
	);
}

function TempVoiceStage() {
	return (
		<div className="rounded-control border border-border-subtle bg-discord-embed p-3 shadow-sm">
			<p className="text-2xs font-bold text-discord-text-muted">음성 채널</p>
			<div className="mt-2 space-y-1.5">
				<div className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-discord-text-muted">
					<Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
					<Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
					<span>방 만들기</span>
				</div>
				<div className="flex items-center justify-between rounded-control-inner border border-discord-btn-active bg-discord-bg px-2.5 py-1.5">
					<span className="flex items-center gap-1.5 text-xs font-semibold text-discord-text">
						<Volume2 className="h-3.5 w-3.5 text-discord-voice" aria-hidden="true" />
						서름님의 방
					</span>
					<span className="text-2xs font-semibold tabular-nums text-discord-text-muted">3명</span>
				</div>
			</div>
			<p className="mt-2 px-1 text-2xs font-medium text-discord-text-muted">모두 퇴장하면 빈 방은 자동 삭제돼요</p>
		</div>
	);
}

function MiniGamesLifeStage() {
	return (
		<div className="grid grid-cols-2 gap-2">
			<div className="rounded-control bg-surface-1 p-2.5 ring-1 ring-border-subtle">
				<div className="flex items-center gap-1.5 text-2xs font-semibold text-muted-foreground">
					<CalendarCheck className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
					<span>/출석</span>
				</div>
				<p className="mt-1 text-xs font-bold tabular-nums text-foreground">12일 연속</p>
			</div>
			<div className="rounded-control bg-surface-1 p-2.5 ring-1 ring-border-subtle">
				<div className="flex items-center gap-1.5 text-2xs font-semibold text-muted-foreground">
					<Dices className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
					<span>/주사위</span>
				</div>
				<p className="mt-1 text-xs font-bold tabular-nums text-foreground">3 + 5 = 8</p>
			</div>
			<div className="rounded-control bg-surface-1 p-2.5 ring-1 ring-border-subtle">
				<div className="flex items-center gap-1.5 text-2xs font-semibold text-muted-foreground">
					<CloudSun className="h-3.5 w-3.5 text-info" aria-hidden="true" />
					<span>/날씨</span>
				</div>
				<p className="mt-1 text-xs font-bold tabular-nums text-foreground">서울 18°C</p>
			</div>
			<div className="rounded-control bg-surface-1 p-2.5 ring-1 ring-border-subtle">
				<div className="flex items-center gap-1.5 text-2xs font-semibold text-muted-foreground">
					<Star className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
					<span>/운세</span>
				</div>
				<p className="mt-1 text-xs font-bold text-foreground">별자리</p>
			</div>
		</div>
	);
}

function AutoplaySponsorStage() {
	return (
		<div className="rounded-control border border-border-subtle bg-surface-1 p-3 shadow-sm">
			<div className="flex items-center justify-between gap-2 text-2xs">
				<span className="inline-flex items-center gap-1 font-semibold text-primary-text">
					<SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
					스폰서 구간 자동 스킵
				</span>
				<span className="font-medium tabular-nums text-muted-foreground">01:42 / 03:28</span>
			</div>
			<div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-2">
				<div className="absolute inset-y-0 left-0 w-[34%] bg-primary-control" />
				<div className="absolute inset-y-0 left-[34%] w-[18%] bg-warning/75" />
				<div className="absolute inset-y-0 left-[52%] w-[14%] bg-primary-control" />
			</div>
			<div className="mt-3 flex items-center justify-between gap-2 rounded-control-inner bg-surface-2/80 px-2.5 py-2">
				<div className="flex min-w-0 items-center gap-2">
					<ListMusic className="h-3.5 w-3.5 shrink-0 text-primary-text" aria-hidden="true" />
					<div className="min-w-0">
						<p className="text-2xs font-medium text-muted-foreground">다음 추천곡 자동 대기</p>
						<p className="truncate text-xs font-semibold text-foreground">밤하늘 플레이리스트</p>
					</div>
				</div>
				<span className="shrink-0 rounded-full bg-surface-1 px-2 py-0.5 text-2xs font-semibold text-primary-text">자동</span>
			</div>
		</div>
	);
}

function GiveawayScheduledStage() {
	return (
		<div className="rounded-control border border-border-subtle bg-discord-embed p-3 shadow-sm">
			<div className="rounded-control-inner bg-discord-bg p-2.5">
				<p className="flex items-center gap-1.5 text-xs font-bold text-discord-text">
					<Gift className="h-3.5 w-3.5 shrink-0 text-primary-text" aria-hidden="true" />
					<span className="truncate">주말 기프티콘 추첨</span>
				</p>
				<p className="mt-1 text-2xs font-medium tabular-nums text-discord-text-muted">참여 24명 · 마감 2시간 전</p>
			</div>
			<div className="mt-2.5 flex items-center justify-between gap-2">
				<span className="inline-flex items-center gap-1 text-2xs font-medium text-discord-text-muted">
					<Clock className="h-3.5 w-3.5" aria-hidden="true" />
					예약 메시지 등록됨
				</span>
				<span className="inline-flex items-center gap-1 rounded-full border border-discord-btn-active bg-discord-bg px-2 py-0.5 text-2xs font-bold tabular-nums text-discord-text">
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
		title: "역할 패널 · 문의 티켓",
		description: "버튼 한 번으로 원하는 역할을 직접 고르고, 운영진과 비공개 문의 티켓을 바로 열어요.",
		commands: ["/역할패널", "/티켓"],
		visual: <RoleTicketStage />,
	},
	{
		id: "dashboard-settings",
		title: "웹 대시보드 실시간 설정",
		description: "기본 볼륨, 반복 모드, 관련곡 자동 추가까지 웹에서 바꾸면 서버에 바로 반영돼요.",
		commands: ["웹 대시보드"],
		visual: <DashboardSettingsStage />,
	},
	{
		id: "temp-voice",
		title: "임시 음성 채널 자동 생성",
		description: "전용 채널에 들어가면 나만의 음성 방이 열리고, 모두가 나가면 빈 방이 자동 정리돼요.",
		commands: ["입장 시 자동 생성"],
		visual: <TempVoiceStage />,
	},
	{
		id: "games-life",
		title: "출석 · 미니게임 · 생활 도구",
		description: "매일 출석 기록을 쌓고 주사위, 날씨, 별자리 운세까지 채팅방에서 가볍게 즐겨요.",
		commands: ["/출석", "/주사위", "/날씨"],
		visual: <MiniGamesLifeStage />,
	},
	{
		id: "autoplay-sponsor",
		title: "추천곡 자동재생 · 스폰서 스킵",
		description: "재생 목록이 끝나도 분위기에 맞는 곡을 이어 틀고, 영상 속 스폰서 구간은 알아서 넘겨요.",
		commands: ["/재생", "/음악 추천"],
		visual: <AutoplaySponsorStage />,
	},
	{
		id: "giveaway-starboard",
		title: "예약 메시지 · 추첨 · 스타보드",
		description: "정해진 시각에 공지를 올리고, 버튼 추첨 이벤트와 스타보드로 서버 명장면을 모아둬요.",
		commands: ["/추첨", "/예약메시지"],
		visual: <GiveawayScheduledStage />,
	},
];

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const CARD_STAGGER_DELAYS = [0, 0.045, 0.08, 0.11, 0.13, 0.145] as const;

export function FeatureShowcaseSection() {
	const shouldReduce = useReducedMotion();

	return (
		<section className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
				<m.div
					initial={shouldReduce ? false : { opacity: 0, y: 12 }}
					whileInView={{ opacity: 1, y: 0 }}
					viewport={{ once: true, amount: "some" }}
					transition={{ duration: motionBase, ease: EASE_OUT }}
				>
					<h2 className="break-keep text-3xl font-extrabold leading-[1.16] tracking-[-0.035em] text-foreground sm:text-5xl">
						음악 그 이상, 서버 운영까지 끝까지.
					</h2>
					<p className="mt-3 max-w-2xl break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
						봇을 여러 개 초대할 필요 없어요. 역할 관리, 문의 티켓, 임시 음성 채널, 커뮤니티 놀이까지 한 곳에서 다뤄요.
					</p>
				</m.div>

				<div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
					{SHOWCASE_CARDS.map((card, index) => (
						<m.article
							key={card.id}
							initial={shouldReduce ? false : { opacity: 0, y: 10 }}
							whileInView={{ opacity: 1, y: 0 }}
							viewport={{ once: true, amount: "some" }}
							transition={{
								duration: 0.28,
								delay: shouldReduce ? 0 : (CARD_STAGGER_DELAYS[index] ?? 0.145),
								ease: EASE_OUT,
							}}
							className="flex flex-col overflow-hidden rounded-card bg-surface-1 ring-1 ring-border-subtle"
						>
							<div className="flex h-48 flex-col justify-center overflow-hidden border-b border-border-subtle bg-surface-2/60 p-3.5">
								{card.visual}
							</div>
							<div className="flex flex-1 flex-col justify-between p-5">
								<div>
									<h3 className="text-base font-bold tracking-tight text-foreground">{card.title}</h3>
									<p className="mt-1.5 break-keep text-sm font-medium leading-relaxed text-muted-foreground">{card.description}</p>
								</div>
								<div className="mt-4 flex flex-wrap gap-1.5">
									{card.commands.map((command) => (
										<span key={command} className="rounded-control-inner bg-surface-2 px-2 py-0.5 text-2xs font-semibold text-primary-text">
											{command}
										</span>
									))}
								</div>
							</div>
						</m.article>
					))}
				</div>
			</div>
		</section>
	);
}

export function FeatureCatalogSection() {
	const [selectedGroup, setSelectedGroup] = useState<FeatureGroupName>("전체");

	return (
		<section className="border-t border-border-subtle py-20 sm:py-24">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
				<h2 className="text-center break-keep text-2xl font-extrabold tracking-[-0.03em] text-foreground sm:text-4xl">
					시루가 할 수 있는 모든 기능
				</h2>
				<p className="mt-3 text-center break-keep text-sm font-medium text-muted-foreground sm:text-base">
					카테고리를 눌러 우리 서버에 필요한 기능을 바로 살펴보세요.
				</p>

				<div className="mt-7 flex flex-wrap items-center justify-center gap-2">
					<button
						type="button"
						aria-pressed={selectedGroup === "전체"}
						onClick={() => setSelectedGroup("전체")}
						className={cn(
							"inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-control duration-fast active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
							selectedGroup === "전체"
								? "bg-primary-control text-primary-control-text shadow-sm"
								: "bg-surface-1 text-muted-foreground ring-1 ring-border-subtle hover:bg-surface-2 hover:text-foreground",
						)}
					>
						전체
					</button>
					{FEATURE_GROUPS.map((group) => {
						const isSelected = selectedGroup === group.name;
						return (
							<button
								key={group.name}
								type="button"
								aria-pressed={isSelected}
								onClick={() => setSelectedGroup(group.name)}
								className={cn(
									"inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-control duration-fast active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
									isSelected
										? "bg-primary-control text-primary-control-text shadow-sm"
										: "bg-surface-1 text-muted-foreground ring-1 ring-border-subtle hover:bg-surface-2 hover:text-foreground",
								)}
							>
								<SiruIcon name={group.icon} size={15} />
								<span>{group.name}</span>
							</button>
						);
					})}
				</div>

				<ul className="mx-auto mt-6 flex max-w-4xl flex-wrap justify-center gap-2">
					{ALL_FEATURES.filter((feature) => selectedGroup === "전체" || feature.group === selectedGroup).map((feature) => (
						<li
							key={feature.label}
							className="rounded-control bg-surface-1 px-3 py-1.5 text-xs font-medium text-foreground ring-1 ring-border-subtle"
						>
							{feature.label}
						</li>
					))}
				</ul>

				<div className="mt-8 flex justify-center">
					<Link
						href="/servers"
						className="inline-flex items-center gap-1.5 rounded-control px-3 py-2 text-sm font-semibold text-primary-text transition-control duration-fast hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
					>
						<span>웹 대시보드에서 전체 설정 보기</span>
						<ArrowUpRight className="h-4 w-4" aria-hidden="true" />
					</Link>
				</div>
			</div>
		</section>
	);
}
