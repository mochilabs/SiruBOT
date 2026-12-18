"use client";

import { type ReactNode, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, m, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { CalendarCheck2, ChevronDown, PartyPopper, ShieldCheck, Ticket, Volume2 } from "lucide-react";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { GamesLifePreview } from "@/components/home/previews/games-life-preview";
import { ServerOpsPreview } from "@/components/home/previews/server-ops-preview";
import { SiruIcon } from "@/components/home/siru-icon";
import { useScrollSlots } from "@/components/home/use-scroll-slots";
import { Collapse } from "@/components/motion/primitives";
import { M3_SPRING } from "@/components/motion/tokens";
import { StatusDot } from "@/components/primitives/status-dot";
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
	icon: LucideIcon;
}

const BOTS: readonly Bot[] = [
	{ id: "roles", name: "역할 봇", skill: "역할 패널", icon: ShieldCheck },
	{ id: "ticket", name: "티켓 봇", skill: "문의 티켓", icon: Ticket },
	{ id: "voice", name: "음성방 봇", skill: "임시 음성 채널", icon: Volume2 },
	{ id: "attendance", name: "출석 봇", skill: "출석", icon: CalendarCheck2 },
	{ id: "giveaway", name: "추첨 봇", skill: "추첨", icon: PartyPopper },
];

interface Beat {
	previewKey: string;
	title: string;
	line: string;
	preview: ReactNode;
}

const INTRO = { title: "서버에 봇이 이렇게 많아요", line: "스크롤하면 하던 일이 시루 한 줄로 모여요." };

const BEATS: readonly Beat[] = [
	{ previewKey: "roles", title: "버튼만 누르면 역할이 붙어요", line: "멤버가 직접 고르니 운영진은 손 뗄 수 있어요.", preview: <ServerOpsPreview tab="roles" /> },
	{ previewKey: "ticket", title: "문의는 비공개 티켓으로", line: "버튼 하나로 운영진만 보는 채널이 열려요.", preview: <ServerOpsPreview tab="ticket" /> },
	{ previewKey: "voice", title: "음성방은 들어가면 생기고, 비면 사라져요", line: "빈 방 정리는 시루가 해요.", preview: <ServerOpsPreview tab="voice" /> },
	{ previewKey: "games", title: "채팅방이 심심할 틈 없게", line: "출석, 주사위, 가위바위보까지. 직접 눌러 보세요.", preview: <GamesLifePreview /> },
	{ previewKey: "games", title: "추첨과 이벤트도 한곳에서", line: "버튼 한 번으로 참여하고, 정해진 시각에 결과를 알려요.", preview: <GamesLifePreview /> },
];

const FINALE_SLOT = BEATS.length + 1;
const TOTAL_SLOTS = BEATS.length + 2;
const FINALE_TAIL = 0.6;
const SLOT_SVH = 44;
const LIST_MIN_HEIGHT = "min-h-48";

const goneAt = (slot: number): ReadonlySet<string> => new Set(BOTS.slice(0, Math.max(0, slot)).map((bot) => bot.id));

function SiruRow({ skills }: { skills: readonly Bot[] }) {
	return (
		<m.li layout className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-control bg-discord-btn-active px-3 py-2">
			<span className="relative size-8 shrink-0">
				<span className="absolute inset-0 overflow-hidden rounded-full">
					<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="32px" className="object-cover" />
				</span>
				<StatusDot status="ready" size="md" className="absolute -bottom-0.5 -right-0.5 ring-2 ring-discord-embed" />
			</span>
			<span className="text-sm font-semibold text-discord-text">시루</span>
			<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
			{skills.map((bot) => (
				<m.span
					key={bot.id}
					layoutId={`skill-${bot.id}`}
					transition={M3_SPRING.expressive.defaultSpatial}
					className="rounded-full bg-primary-control px-2.5 py-0.5 text-xs font-semibold text-primary-control-text"
				>
					+ {bot.skill}
				</m.span>
			))}
		</m.li>
	);
}

function BotRow({ bot, tall }: { bot: Bot; tall: boolean }) {
	return (
		<m.li
			layout
			initial={false}
			exit={{ opacity: 0, height: 0, minHeight: 0 }}
			transition={M3_SPRING.expressive.defaultSpatial}
			className={cn("flex items-center gap-2.5 overflow-hidden rounded-control px-3", tall ? "min-h-12" : "min-h-11")}
		>
			<span aria-hidden className="relative size-8 shrink-0">
				<span className="absolute inset-0 flex items-center justify-center rounded-full bg-discord-btn-active text-discord-text-muted">
					<bot.icon size={14} aria-hidden />
				</span>
				<StatusDot status="ready" size="md" className="absolute -bottom-0.5 -right-0.5 ring-2 ring-discord-embed" />
			</span>
			<span className="text-sm font-medium text-discord-text-muted">{bot.name}</span>
			<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
			<m.span layoutId={`skill-${bot.id}`} className="ml-auto rounded-full bg-discord-btn-active px-2 py-0.5 text-2xs font-medium text-discord-text-muted">
				{bot.skill}
			</m.span>
		</m.li>
	);
}

function BotCounter({ count }: { count: number }) {
	return (
		<span className="flex items-baseline gap-1.5" aria-live="polite">
			<span className="text-xs font-semibold text-discord-text-muted">서버의 봇</span>
			<span className="relative inline-flex h-11 min-w-8 justify-center overflow-hidden font-title text-5xl font-bold leading-none tabular-nums text-discord-text">
				<AnimatePresence initial={false} mode="popLayout">
					<m.span key={count} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={M3_SPRING.expressive.defaultSpatial}>
						{count}
					</m.span>
				</AnimatePresence>
			</span>
			<span className="text-xs font-semibold text-discord-text-muted">개</span>
		</span>
	);
}

function MemberList({ gone, tall = false, footer }: { gone: ReadonlySet<string>; tall?: boolean; footer?: ReactNode }) {
	const staying = BOTS.filter((bot) => !gone.has(bot.id));
	const absorbed = BOTS.filter((bot) => gone.has(bot.id));
	return (
		<LayoutGroup>
			<div className="rounded-card border border-border-subtle bg-discord-embed p-4">
				<div className="pb-3">
					<BotCounter count={BOTS.length + 1 - gone.size} />
				</div>
				<ul className={cn("flex flex-col gap-0.5", absorbed.length < BOTS.length && LIST_MIN_HEIGHT)}>
					<SiruRow skills={absorbed} />
					<AnimatePresence initial={false}>
						{staying.map((bot) => (
							<BotRow key={bot.id} bot={bot} tall={tall} />
						))}
					</AnimatePresence>
				</ul>
				{footer}
			</div>
		</LayoutGroup>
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

function StageHint() {
	return (
		<div className="flex flex-col items-start gap-3 rounded-card bg-surface-1 p-6 ring-1 ring-border-subtle">
			<p className="break-keep text-lg font-semibold text-foreground">봇마다 따로 초대하고, 권한도 따로 맞췄죠.</p>
			<ChevronDown aria-hidden className="text-muted-foreground motion-safe:animate-bounce" />
		</div>
	);
}

function FinaleSummary({ onOpenDirectory }: { onOpenDirectory: () => void }) {
	return (
		<div className="flex flex-col items-start gap-5">
			<h3 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl">
				다섯 개 봇이 하던 일,
				<br />
				이제 시루 한 줄로
			</h3>
			<DirectoryLink onOpen={onOpenDirectory} />
		</div>
	);
}

function PinnedCollapse({ onOpenDirectory }: { onOpenDirectory: () => void }) {
	const targetRef = useRef<HTMLElement>(null);
	const slot = useScrollSlots(targetRef, TOTAL_SLOTS, FINALE_TAIL);
	const beat = slot >= 1 && slot <= BEATS.length ? BEATS[slot - 1] : null;
	const caption = beat ?? (slot === 0 ? INTRO : null);
	const stageKey = slot === 0 ? "intro" : slot === FINALE_SLOT ? "finale" : (beat?.previewKey ?? "intro");

	return (
		<section
			ref={targetRef}
			className="relative border-t border-border-subtle"
			style={{ height: `calc(${(TOTAL_SLOTS + FINALE_TAIL) * SLOT_SVH}svh + 100svh)` }}
		>
			<div className="sticky top-0 flex h-svh items-start pt-[max(5rem,12svh)]">
				<div className="mx-auto grid w-full max-w-6xl grid-cols-12 items-start gap-8 px-6 lg:gap-14 lg:px-8">
					<div className="col-span-5 min-w-0">
						<SectionHeading />
						<div className="mt-8">
							<MemberList
								gone={goneAt(slot)}
								footer={
									<Collapse open={slot === FINALE_SLOT}>
										<InviteButton className="mt-4 w-full" />
									</Collapse>
								}
							/>
							<div className="relative mt-4 h-16">
								<AnimatePresence initial={false} mode="popLayout">
									{caption && (
										<m.div key={slot} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
											<p className="break-keep text-base font-semibold text-foreground">{caption.title}</p>
											<p className="mt-1 break-keep text-sm font-medium text-muted-foreground">{caption.line}</p>
										</m.div>
									)}
								</AnimatePresence>
							</div>
						</div>
					</div>
					<div className="col-span-7 grid min-w-0 self-center">
						<AnimatePresence initial={false}>
							<m.div
								key={stageKey}
								className="col-start-1 row-start-1 min-w-0 self-center [@media(max-height:759px)]:[zoom:0.78] [@media(max-width:959px)]:[zoom:0.78]"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1, transition: { duration: 0.2, delay: 0.12 } }}
								exit={{ opacity: 0, transition: { duration: 0.12 } }}
							>
								{slot === FINALE_SLOT ? <FinaleSummary onOpenDirectory={onOpenDirectory} /> : beat ? beat.preview : <StageHint />}
							</m.div>
						</AnimatePresence>
					</div>
				</div>
			</div>
		</section>
	);
}

function FlowCollapse({ onOpenDirectory, reducedMotion }: { onOpenDirectory: () => void; reducedMotion: boolean }) {
	const targetRef = useRef<HTMLDivElement>(null);
	const { scrollYProgress } = useScroll({ target: targetRef, offset: ["start 0.55", "end 0.95"] });
	const [leftCount, setLeftCount] = useState(reducedMotion ? BOTS.length : 0);

	useMotionValueEvent(scrollYProgress, "change", (progress) => {
		if (!reducedMotion) setLeftCount(Math.min(BOTS.length, Math.max(0, Math.floor(progress * (BOTS.length + 1)))));
	});

	const gone = new Set(BOTS.slice(0, leftCount).map((bot) => bot.id));

	return (
		<section className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
				<SectionHeading />
				<div ref={targetRef} className={cn("mt-8 max-w-md", !reducedMotion && "min-h-[150svh]")}>
					<div className={cn(!reducedMotion && "sticky top-20")}>
						<MemberList
							gone={gone}
							tall
							footer={
								<Collapse open={leftCount === BOTS.length}>
									<InviteButton className="mt-4 w-full" />
								</Collapse>
							}
						/>
					</div>
				</div>
				<DirectoryLink onOpen={onOpenDirectory} />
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
