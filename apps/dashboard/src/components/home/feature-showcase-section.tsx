"use client";

import { type ReactNode, useState } from "react";
import { useInView } from "react-intersection-observer";
import Link from "next/link";
import { m, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { ConsolidationTile, type ShowcaseCategory, useAbsorbStory } from "@/components/home/bot-showcase/consolidation-tile";
import { DiceDemo, GiveawayDemo, RolesDemo } from "@/components/home/bot-showcase/demos";
import { GRID_VARIANTS, TILE_VARIANTS, useStep } from "@/components/home/bot-showcase/motion";
import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { SiruIcon } from "@/components/home/siru-icon";
import { Collapse } from "@/components/motion/primitives";
import { buttonVariants } from "@/components/ui/button";
import { CTA_HOVER } from "@/components/ui/button-variants";
import { type SiruIconName } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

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
function FeatureDirectory() {
	const [openGroup, setOpenGroup] = useState<string | null>(null);

	return (
		<div id="feature-directory" className="border-t border-border-subtle pt-10">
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


interface Category {
	id: ShowcaseCategory;
	icon: SiruIconName;
	name: string;
	title: string;
	line: string;
	includes: string;
	periodMs: number;
	Demo: (props: { step: number }) => ReactNode;
}

const CATEGORIES: readonly Category[] = [
	{
		id: "manage",
		icon: "dashboard",
		name: "서버 운영",
		title: "운영진 일은 줄이고",
		line: "역할 지급, 문의 접수, 빈 음성방 정리를 버튼과 자동화에 맡겨요.",
		includes: "역할 패널 · 문의 티켓 · 임시 음성 채널 · 예약 메시지",
		periodMs: 1100,
		Demo: RolesDemo,
	},
	{
		id: "events",
		icon: "speech",
		name: "이벤트",
		title: "모일 이유는 늘리고",
		line: "추첨과 출석, 생일 축하로 멤버가 다시 들어올 일을 만들어요.",
		includes: "추첨 · 출석 · 생일 알림 · 스타보드",
		periodMs: 900,
		Demo: GiveawayDemo,
	},
	{
		id: "play",
		icon: "gamepad",
		name: "놀이",
		title: "채팅은 심심하지 않게",
		line: "주사위, 가위바위보, 숫자 세기로 대화가 끊길 틈이 없어요.",
		includes: "미니게임 · 숫자 세기 · 별자리 운세",
		periodMs: 1600,
		Demo: DiceDemo,
	},
];

function CategoryTile({ category, active, reduced, wide, className }: { category: Category; active: boolean; reduced: boolean; wide?: boolean; className?: string }) {
	const step = useStep(active, reduced, category.periodMs);
	const { Demo } = category;

	return (
		<m.li
			variants={TILE_VARIANTS}
			className={cn(
				"flex min-w-0 flex-col gap-6 rounded-card bg-surface-1 p-5 ring-1 ring-border-subtle transition-control sm:p-6",
				wide && "lg:grid lg:grid-cols-2 lg:items-center lg:gap-8",
				className,
			)}
		>
			<div className="flex flex-col">
				<span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
					<SiruIcon name={category.icon} size={18} />
					{category.name}
				</span>
				<h3 className="font-title mt-3 break-keep text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-foreground">{category.title}</h3>
				<p className="mt-2 break-keep text-sm font-medium leading-relaxed text-muted-foreground">{category.line}</p>
				<p className="mt-4 break-keep text-xs font-medium text-muted-foreground">{category.includes}</p>
			</div>
			<div aria-hidden className={cn("flex h-40 flex-col justify-center overflow-hidden rounded-control bg-surface-2 p-5", !wide && "order-first")}>
				<Demo step={step} />
			</div>
		</m.li>
	);
}

function InviteButton({ className }: { className?: string }) {
	return (
		<Link
			href="/invite"
			className={cn(buttonVariants({ variant: "cta", size: "xl" }), CTA_HOVER, "h-14 justify-center gap-2 px-7 text-base font-bold", className)}
		>
			<InviteCtaIcon />시루 초대하기
		</Link>
	);
}

function CtaTile({ onOpenDirectory, className }: { onOpenDirectory: () => void; className?: string }) {
	return (
		<m.li
			variants={TILE_VARIANTS}
			className={cn("flex min-w-0 flex-col justify-between gap-6 rounded-card bg-surface-1 p-6 ring-1 ring-border-subtle sm:flex-row sm:items-center", className)}
		>
			<div>
				<h3 className="font-title break-keep text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-foreground sm:text-3xl">초대 한 번이면 준비 끝이에요</h3>
				<button
					type="button"
					onClick={onOpenDirectory}
					className="group/cta mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control text-sm font-semibold text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					기능 {FEATURE_COUNT}가지 전부 보기
					<ChevronDown size={16} aria-hidden />
				</button>
			</div>
			<InviteButton className="w-full shrink-0 sm:w-auto" />
		</m.li>
	);
}

function BentoStage({ onOpenDirectory, reducedMotion }: { onOpenDirectory: () => void; reducedMotion: boolean }) {
	const { ref, inView } = useInView({ threshold: 0.2 });
	const absorbedAll = useAbsorbStory(inView, reducedMotion);
	const [manage, events, play] = CATEGORIES;
	const tileProps = (category: Category) => ({ category, active: inView, reduced: reducedMotion });

	return (
		<section ref={ref} className="border-t border-border-subtle py-12 sm:py-16">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
				<h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl">봇은 시루 하나면 돼요</h2>
				<p className="mt-3 max-w-xl break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
					역할 봇, 티켓 봇, 추첨 봇을 따로 들일 필요 없어요. 권한도 설정도 한 번이면 끝나요.
				</p>
				<m.ul
					className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
					variants={GRID_VARIANTS}
					initial="hidden"
					whileInView="visible"
					viewport={{ once: true, margin: "-80px" }}
				>
					<ConsolidationTile absorbedAll={absorbedAll} className="md:col-span-2 lg:col-span-1 lg:row-span-2" />
					<CategoryTile {...tileProps(manage)} wide className="md:col-span-2" />
					<CategoryTile {...tileProps(events)} />
					<CategoryTile {...tileProps(play)} />
					<CtaTile onOpenDirectory={onOpenDirectory} className="md:col-span-2 lg:col-span-3" />
				</m.ul>
			</div>
		</section>
	);
}

export function FeatureShowcaseSection() {
	const reducedMotion = Boolean(useReducedMotion());
	const [directoryOpen, setDirectoryOpen] = useState(false);

	const openDirectory = () => {
		setDirectoryOpen(true);
		requestAnimationFrame(() => document.getElementById("feature-directory")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" }));
	};

	return (
		<>
			<BentoStage onOpenDirectory={openDirectory} reducedMotion={reducedMotion} />
			<Collapse open={directoryOpen}>
				<div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6 sm:pb-28 lg:px-8">
					<FeatureDirectory />
				</div>
			</Collapse>
		</>
	);
}
