"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { GamesLifePreview } from "@/components/home/previews/games-life-preview";
import { ServerOpsPreview } from "@/components/home/previews/server-ops-preview";
import { SiruIcon } from "@/components/home/siru-icon";
import { useScrollSlots } from "@/components/home/use-scroll-slots";
import { Collapse } from "@/components/motion/primitives";
import { M3_SPRING } from "@/components/motion/tokens";
import { buttonVariants } from "@/components/ui/button";
import { CTA_HOVER } from "@/components/ui/button-variants";
import { useMediaQuery } from "@/hooks/use-media-query";
import { SIRU_ASSETS, type SiruIconName } from "@/lib/brand-assets";
import { minWidth } from "@/lib/breakpoints";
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
interface Bot {
	id: string;
	name: string;
	skill: string;
	leavesAt: number;
}

const BOTS: readonly Bot[] = [
	{ id: "roles", name: "역할 봇", skill: "역할 패널", leavesAt: 0 },
	{ id: "ticket", name: "티켓 봇", skill: "문의 티켓", leavesAt: 1 },
	{ id: "voice", name: "음성방 봇", skill: "임시 음성 채널", leavesAt: 2 },
	{ id: "attendance", name: "출석 봇", skill: "출석", leavesAt: 3 },
	{ id: "giveaway", name: "추첨 봇", skill: "추첨", leavesAt: 3 },
];

interface Beat {
	title: string;
	line: string;
	preview: ReactNode;
}

const BEATS: readonly Beat[] = [
	{ title: "버튼만 누르면 역할이 붙어요", line: "멤버가 직접 고르니 운영진은 손 뗄 수 있어요.", preview: <ServerOpsPreview tab="roles" /> },
	{ title: "문의는 비공개 티켓으로", line: "버튼 하나로 운영진만 보는 채널이 열려요.", preview: <ServerOpsPreview tab="ticket" /> },
	{ title: "음성방은 들어가면 생기고, 비면 사라져요", line: "빈 방 정리는 시루가 해요.", preview: <ServerOpsPreview tab="voice" /> },
	{ title: "채팅방이 심심할 틈 없게", line: "출석, 주사위, 가위바위보까지. 직접 눌러 보세요.", preview: <GamesLifePreview /> },
];

const FINALE_SLOT = BEATS.length;
const TOTAL_SLOTS = BEATS.length + 1;
const SLOT_SVH = 36;
const TOTAL_PEOPLE = BOTS.length + 1;

function SiruRow({ skills }: { skills: readonly string[] }) {
	return (
		<li className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-control bg-surface-2 px-3 py-2">
			<span className="relative size-7 shrink-0 overflow-hidden rounded-full">
				<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="28px" className="object-cover" />
			</span>
			<span className="text-sm font-semibold text-foreground">시루</span>
			<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
			<AnimatePresence initial={false}>
				{skills.map((skill) => (
					<m.span
						key={skill}
						layout
						initial={{ opacity: 0, scale: 0.8 }}
						animate={{ opacity: 1, scale: 1 }}
						transition={M3_SPRING.expressive.defaultSpatial}
						className="rounded-full bg-primary-control px-2 py-0.5 text-xs font-semibold text-primary-control-text"
					>
						+ {skill}
					</m.span>
				))}
			</AnimatePresence>
		</li>
	);
}

function BotRow({ bot, tall }: { bot: Bot; tall: boolean }) {
	return (
		<m.li
			layout
			initial={false}
			exit={{ opacity: 0, x: -16, height: 0 }}
			transition={M3_SPRING.expressive.defaultSpatial}
			className={cn("flex items-center gap-2.5 overflow-hidden rounded-control px-3", tall ? "min-h-11" : "min-h-10")}
		>
			<span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs font-semibold text-muted-foreground">
				{bot.name.slice(0, 1)}
			</span>
			<span className="text-sm font-medium text-muted-foreground">{bot.name}</span>
			<span className="rounded-sm bg-surface-3 px-1 py-0.5 text-2xs font-bold leading-none text-muted-foreground">앱</span>
		</m.li>
	);
}

function BotCounter({ count }: { count: number }) {
	return (
		<span className="flex items-baseline gap-1.5" aria-live="polite">
			<span className="text-sm font-medium text-muted-foreground">초대한 봇</span>
			<span className="relative inline-flex h-12 min-w-8 justify-center overflow-hidden font-title text-5xl font-bold leading-none tabular-nums text-foreground">
				<AnimatePresence initial={false} mode="popLayout">
					<m.span key={count} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={M3_SPRING.expressive.defaultSpatial}>
						{count}
					</m.span>
				</AnimatePresence>
			</span>
			<span className="text-sm font-medium text-muted-foreground">개</span>
		</span>
	);
}

function MemberList({ gone, tall = false }: { gone: ReadonlySet<string>; tall?: boolean }) {
	const staying = BOTS.filter((bot) => !gone.has(bot.id));
	const skills = BOTS.filter((bot) => gone.has(bot.id)).map((bot) => bot.skill);
	return (
		<div className="rounded-card bg-surface-1 p-3 ring-1 ring-border-subtle">
			<div className="flex items-center justify-between px-2 pb-2">
				<BotCounter count={TOTAL_PEOPLE - gone.size} />
			</div>
			<ul className="flex flex-col gap-0.5">
				<SiruRow skills={skills} />
				<AnimatePresence initial={false}>
					{staying.map((bot) => (
						<BotRow key={bot.id} bot={bot} tall={tall} />
					))}
				</AnimatePresence>
			</ul>
		</div>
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

function DirectoryLink({ onOpen }: { onOpen: () => void }) {
	return (
		<button
			type="button"
			onClick={onOpen}
			className="group/cta inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control text-sm font-semibold text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			기능 {FEATURE_COUNT}가지 전부 보기
			<ChevronDown size={16} aria-hidden />
		</button>
	);
}

function Finale({ onOpenDirectory }: { onOpenDirectory: () => void }) {
	return (
		<div className="flex flex-col items-start gap-6">
			<h3 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl">이제 봇 목록이 한 줄이에요</h3>
			<div className="flex flex-col items-start gap-3">
				<InviteButton />
				<DirectoryLink onOpen={onOpenDirectory} />
			</div>
		</div>
	);
}

function SectionHeading() {
	return (
		<>
			<h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl">봇은 시루 하나면 돼요</h2>
			<p className="mt-3 max-w-xl break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
				역할, 티켓, 음성방, 출석, 추첨. 봇마다 따로 초대하고 권한 맞추던 일을 시루가 한곳에서 맡아요.
			</p>
		</>
	);
}

function goneAt(slot: number): ReadonlySet<string> {
	return new Set(BOTS.filter((bot) => bot.leavesAt <= slot).map((bot) => bot.id));
}

function PinnedCollapse({ onOpenDirectory }: { onOpenDirectory: () => void }) {
	const targetRef = useRef<HTMLElement>(null);
	const slot = useScrollSlots(targetRef, TOTAL_SLOTS);
	const beat = BEATS[slot];

	return (
		<section ref={targetRef} className="relative border-t border-border-subtle" style={{ height: `calc(${TOTAL_SLOTS * SLOT_SVH}svh + 100svh)` }}>
			<div className="sticky top-0 flex h-svh items-center">
				<div className="mx-auto grid w-full max-w-6xl grid-cols-12 items-center gap-8 px-6 lg:gap-14 lg:px-8">
					<div className="col-span-5 min-w-0">
						<SectionHeading />
						<div className="mt-8">
							<MemberList gone={goneAt(slot)} />
							<div className="mt-4 min-h-16">
								<AnimatePresence mode="wait" initial={false}>
									{beat && (
										<m.div key={slot} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
											<p className="break-keep text-base font-semibold text-foreground">{beat.title}</p>
											<p className="mt-1 break-keep text-sm font-medium text-muted-foreground">{beat.line}</p>
										</m.div>
									)}
								</AnimatePresence>
							</div>
						</div>
					</div>
					<div className="col-span-7 grid min-w-0">
						<AnimatePresence initial={false}>
							<m.div
								key={slot === FINALE_SLOT ? "finale" : beat.title}
								className="col-start-1 row-start-1 min-w-0 self-center [@media(max-height:759px)]:[zoom:0.78] [@media(max-width:959px)]:[zoom:0.78]"
								initial={{ opacity: 0, y: 32, scale: 0.98 }}
								animate={{ opacity: 1, y: 0, scale: 1 }}
								exit={{ opacity: 0, y: -24, scale: 0.98 }}
								transition={{ default: M3_SPRING.expressive.defaultSpatial, opacity: M3_SPRING.expressive.defaultEffects }}
							>
								{slot === FINALE_SLOT ? <Finale onOpenDirectory={onOpenDirectory} /> : beat.preview}
							</m.div>
						</AnimatePresence>
					</div>
				</div>
			</div>
		</section>
	);
}

const LEAVE_INTERVAL_MS = 450;

function FlowCollapse({ onOpenDirectory, reducedMotion }: { onOpenDirectory: () => void; reducedMotion: boolean }) {
	const { ref, inView } = useInView({ triggerOnce: true, threshold: 0.4 });
	const [leftCount, setLeftCount] = useState(reducedMotion ? BOTS.length : 0);

	useEffect(() => {
		if (!inView || reducedMotion) return undefined;
		const timer = setInterval(() => setLeftCount((count) => Math.min(BOTS.length, count + 1)), LEAVE_INTERVAL_MS);
		return () => clearInterval(timer);
	}, [inView, reducedMotion]);

	const gone = new Set(BOTS.slice(0, leftCount).map((bot) => bot.id));

	return (
		<section className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
				<SectionHeading />
				<div ref={ref} className="mt-8 max-w-md">
					<MemberList gone={gone} tall />
					<Collapse open={leftCount === BOTS.length}>
						<div className="flex flex-col items-start gap-2 pt-5">
							<p className="break-keep text-lg font-bold text-foreground">이제 봇 목록이 한 줄이에요</p>
							<InviteButton className="w-full sm:w-auto" />
						</div>
					</Collapse>
				</div>
				<ul className="mt-14 space-y-12">
					{[BEATS[0], BEATS[3]].map((beat) => (
						<li key={beat.title} className="min-w-0">
							<h3 className="break-keep text-lg font-semibold text-foreground">{beat.title}</h3>
							<p className="mt-2 break-keep text-sm font-medium leading-relaxed text-muted-foreground">{beat.line}</p>
							<div className="mt-5 min-w-0">{beat.preview}</div>
						</li>
					))}
				</ul>
				<div className="mt-10">
					<DirectoryLink onOpen={onOpenDirectory} />
				</div>
			</div>
		</section>
	);
}


export function FeatureShowcaseSection() {
	const reducedMotion = Boolean(useReducedMotion());
	const pinned = useMediaQuery(`${minWidth("md")} and (min-height: 640px)`) && !reducedMotion;
	const [directoryOpen, setDirectoryOpen] = useState(false);

	const openDirectory = () => {
		setDirectoryOpen(true);
		requestAnimationFrame(() => document.getElementById("feature-directory")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" }));
	};

	return (
		<>
			{pinned ? <PinnedCollapse onOpenDirectory={openDirectory} /> : <FlowCollapse onOpenDirectory={openDirectory} reducedMotion={reducedMotion} />}
			<Collapse open={directoryOpen}>
				<div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6 sm:pb-28 lg:px-8">
					<FeatureDirectory />
				</div>
			</Collapse>
		</>
	);
}
