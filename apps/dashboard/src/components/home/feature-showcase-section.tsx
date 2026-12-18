"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, m, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { CalendarCheck2, ChevronDown, Hash, PartyPopper, ShieldCheck, Ticket, Volume2 } from "lucide-react";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { GamesLifePreview } from "@/components/home/previews/games-life-preview";
import { ServerOpsPreview } from "@/components/home/previews/server-ops-preview";
import { SiruIcon } from "@/components/home/siru-icon";
import { motionBase } from "@/components/motion/durations";
import { Collapse } from "@/components/motion/primitives";
import { M3_EASE, M3_SPRING } from "@/components/motion/tokens";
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

const INTRO = { title: "서버에 봇이 이렇게 많아요", line: "하던 일이 하나씩 시루 한 줄로 모여요." };
const FINALE = { title: "초대도 권한 설정도 한 번이면 끝", line: "다섯 개 봇을 따로 초대할 필요가 없어요." };

const BEATS: readonly Beat[] = [
	{ previewKey: "roles", title: "버튼만 누르면 역할이 붙어요", line: "멤버가 직접 고르니 운영진은 손 뗄 수 있어요.", preview: <ServerOpsPreview tab="roles" /> },
	{ previewKey: "ticket", title: "문의는 비공개 티켓으로", line: "버튼 하나로 운영진만 보는 채널이 열려요.", preview: <ServerOpsPreview tab="ticket" /> },
	{ previewKey: "voice", title: "음성방은 들어가면 생기고, 비면 사라져요", line: "빈 방 정리는 시루가 해요.", preview: <ServerOpsPreview tab="voice" /> },
	{ previewKey: "games", title: "채팅방이 심심할 틈 없게", line: "출석, 주사위, 가위바위보까지. 직접 눌러 보세요.", preview: <GamesLifePreview /> },
	{ previewKey: "games", title: "추첨과 이벤트도 한곳에서", line: "버튼 한 번으로 참여하고, 정해진 시각에 결과를 알려요.", preview: <GamesLifePreview /> },
];

const FINALE_SLOT = BEATS.length + 1;
const INTRO_MS = 2600;
const BEAT_MS = 2800;
const FINALE_MS = 5600;

const goneAt = (slot: number): ReadonlySet<string> => new Set(BOTS.slice(0, Math.max(0, slot)).map((bot) => bot.id));

function Avatar({ icon: Icon }: { icon?: LucideIcon }) {
	return (
		<span aria-hidden className="relative size-8 shrink-0">
			{Icon ? (
				<span className="absolute inset-0 flex items-center justify-center rounded-full bg-discord-btn-active text-discord-text-muted">
					<Icon size={14} aria-hidden />
				</span>
			) : (
				<span className="absolute inset-0 overflow-hidden rounded-full">
					<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="32px" className="object-cover" />
				</span>
			)}
			<StatusDot status="ready" size="md" className="absolute -bottom-0.5 -right-0.5 ring-2 ring-discord-embed" />
		</span>
	);
}

function AppBadge() {
	return <span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>;
}

function BotRow({ bot }: { bot: Bot }) {
	return (
		<m.li layoutId={`bot-row-${bot.id}`} className="flex items-center gap-2.5 rounded-control px-2 py-1">
			<Avatar icon={bot.icon} />
			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-1.5">
					<span className="truncate text-sm font-medium text-discord-text">{bot.name}</span>
					<AppBadge />
				</div>
				<p className="truncate text-2xs font-medium text-discord-text-muted">{bot.skill}</p>
			</div>
		</m.li>
	);
}

function CapabilityRow({ bot, index }: { bot: Bot; index: number }) {
	const Icon = bot.icon;
	return (
		<m.li layoutId={`bot-row-${bot.id}`} className="flex items-center gap-2 py-1 pr-1.5">
			<span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full bg-discord-embed text-discord-text-muted">
				<Icon size={12} aria-hidden />
			</span>
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-medium text-discord-text">{bot.skill}</p>
				<p className="truncate text-2xs text-discord-text-muted">{BEATS[index].line}</p>
			</div>
		</m.li>
	);
}

function SiruCard({ absorbed }: { absorbed: readonly Bot[] }) {
	return (
		<m.li layout className="rounded-control bg-discord-btn-active p-1.5">
			<div className="flex items-center gap-2.5 px-1.5 py-0.5">
				<Avatar />
				<span className="text-sm font-semibold text-discord-text">시루</span>
				<AppBadge />
			</div>
			{absorbed.length > 0 && (
				<ul className="ml-[21px] flex flex-col gap-0.5 border-l-2 border-discord-btn-hover pb-0.5 pl-2">
					{absorbed.map((bot) => (
						<CapabilityRow key={bot.id} bot={bot} index={BOTS.indexOf(bot)} />
					))}
				</ul>
			)}
		</m.li>
	);
}

function RollingCount({ count, className }: { count: number; className?: string }) {
	return (
		<span className={cn("relative inline-flex justify-center overflow-hidden tabular-nums", className)}>
			<AnimatePresence initial={false} mode="popLayout">
				<m.span key={count} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={M3_SPRING.expressive.defaultSpatial}>
					{count}
				</m.span>
			</AnimatePresence>
		</span>
	);
}

function BotCounter({ count, compact }: { count: number; compact?: boolean }) {
	if (compact) {
		return (
			<span className="flex items-center gap-1.5 px-2 text-2xs font-semibold text-discord-text-muted" aria-live="polite">
				<span>서버의 봇</span>
				<span aria-hidden>—</span>
				<RollingCount count={count} className="h-4 min-w-4 text-discord-text" />
			</span>
		);
	}
	return (
		<span className="flex items-baseline gap-1.5" aria-live="polite">
			<span className="text-xs font-semibold text-discord-text-muted">서버의 봇</span>
			<RollingCount count={count} className="h-11 min-w-8 font-title text-5xl font-bold leading-none text-discord-text" />
			<span className="text-xs font-semibold text-discord-text-muted">개</span>
		</span>
	);
}

function MemberList({ gone, footer, sidebar }: { gone: ReadonlySet<string>; footer?: ReactNode; sidebar?: boolean }) {
	const absorbed = BOTS.filter((bot) => gone.has(bot.id));
	const staying = BOTS.filter((bot) => !gone.has(bot.id));
	const rows = (
		<ul className="flex flex-col gap-0.5">
			<SiruCard absorbed={absorbed} />
			<AnimatePresence initial={false}>
				{staying.map((bot) => (
					<BotRow key={bot.id} bot={bot} />
				))}
			</AnimatePresence>
		</ul>
	);
	return (
		<LayoutGroup>
			{sidebar ? (
				<aside className="flex w-64 shrink-0 flex-col overflow-hidden bg-discord-embed py-3" aria-label="서버의 봇 목록">
					<BotCounter compact count={BOTS.length + 1 - gone.size} />
					<div className="my-auto px-2 pt-2">{rows}</div>
				</aside>
			) : (
				<div className="flex min-w-0 flex-1 flex-col p-4">
					<div className="pb-3">
						<BotCounter count={BOTS.length + 1 - gone.size} />
					</div>
					{rows}
					{footer}
				</div>
			)}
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

function BotJoinFeed() {
	return (
		<ul className="m-auto flex w-full max-w-md flex-col gap-1 px-4">
			{BOTS.map((bot, index) => (
				<m.li
					key={bot.id}
					initial={{ opacity: 0, y: 6 }}
					animate={{ opacity: 1, y: 0, transition: { delay: 0.08 * index, duration: motionBase, ease: M3_EASE.effectsDefault } }}
					className="flex items-center gap-3 border-l-2 border-success py-1.5 pl-3"
				>
					<span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-discord-text-muted">
						<bot.icon size={12} aria-hidden />
					</span>
					<p className="text-sm text-discord-text-muted">
						<span className="font-medium text-discord-text">{bot.name}</span> <AppBadge /> 님이 서버에 참가했어요.
					</p>
				</m.li>
			))}
		</ul>
	);
}

function FinaleStage({ onOpenDirectory }: { onOpenDirectory: () => void }) {
	return (
		<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
			<h3 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-discord-text sm:text-4xl">
				다섯 개 봇이 하던 일,
				<br />
				이제 시루 한 줄로
			</h3>
			<div className="flex w-full min-w-0 max-w-xs flex-col items-center gap-4">
				<InviteButton />
				<DirectoryLink onOpen={onOpenDirectory} />
			</div>
		</div>
	);
}

const CHANNELS = [
	{ name: "공지", current: false, voice: false },
	{ name: "수다방", current: true, voice: false },
	{ name: "운영", current: false, voice: false },
	{ name: "음악-라운지", current: false, voice: true },
] as const;

function ChannelSidebar() {
	return (
		<div className="hidden w-44 shrink-0 flex-col justify-between border-r border-discord-btn-active bg-discord-embed lg:flex">
			<div>
				<div className="flex h-11 shrink-0 items-center gap-2 border-b border-discord-btn-active px-3.5">
					<span className="relative h-5 w-5 shrink-0 overflow-hidden rounded-full">
						<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="20px" className="object-cover" />
					</span>
					<span className="truncate text-xs font-bold text-discord-text">시루 라운지</span>
				</div>
				<ul className="space-y-0.5 p-2">
					{CHANNELS.map((channel) => (
						<li key={channel.name}>
							<div
								aria-current={channel.current ? "page" : undefined}
								className={cn(
									"flex items-center gap-1.5 rounded-control-inner px-2 py-1.5 text-xs font-semibold",
									channel.current ? "bg-discord-btn-active text-discord-text" : "text-discord-text-muted",
								)}
							>
								{channel.voice ? <Volume2 size={13} className="shrink-0" aria-hidden /> : <Hash size={13} className="shrink-0" aria-hidden />}
								<span className="min-w-0 flex-1 truncate">{channel.name}</span>
							</div>
							{channel.voice && (
								<div className="flex items-center gap-1.5 pl-6 pr-2 text-2xs text-discord-text-muted">
									<span className="relative h-4 w-4 shrink-0 overflow-hidden rounded-full ring-1 ring-discord-voice">
										<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="16px" className="object-cover" />
									</span>
									<span className="truncate font-medium text-discord-text">시루</span>
									<span className="ml-auto rounded-sm bg-discord-primary px-1 py-px text-3xs font-bold text-white">앱</span>
								</div>
							)}
						</li>
					))}
				</ul>
			</div>
			<div className="border-t border-discord-btn-active px-3 py-2.5">
				<div className="flex items-center gap-1.5 text-2xs font-bold text-discord-voice">
					<span className="size-1.5 rounded-full bg-discord-voice" aria-hidden />
					<span>음성 연결됨</span>
				</div>
				<p className="mt-0.5 truncate text-2xs text-discord-text-muted">음악-라운지 · 시루 라운지</p>
			</div>
		</div>
	);
}

function useStorySlot(active: boolean, reduced: boolean) {
	const [slot, setSlot] = useState(reduced ? FINALE_SLOT : 0);

	useEffect(() => {
		if (!active || reduced) return;
		const delay = slot === 0 ? INTRO_MS : slot === FINALE_SLOT ? FINALE_MS : BEAT_MS;
		const timer = setTimeout(() => setSlot(slot === FINALE_SLOT ? 0 : slot + 1), delay);
		return () => clearTimeout(timer);
	}, [active, reduced, slot]);

	return slot;
}

function StoryStage({ onOpenDirectory, reducedMotion }: { onOpenDirectory: () => void; reducedMotion: boolean }) {
	const { ref, inView } = useInView({ threshold: 0.3 });
	const wide = useMediaQuery(minWidth("md"));
	const slot = useStorySlot(inView, reducedMotion);
	const beat = slot >= 1 && slot <= BEATS.length ? BEATS[slot - 1] : null;
	const caption = beat ?? (slot === 0 ? INTRO : slot === FINALE_SLOT ? FINALE : null);
	const stageKey = slot === 0 ? "intro" : slot === FINALE_SLOT ? "finale" : (beat?.previewKey ?? "intro");

	return (
		<section ref={ref} className="border-t border-border-subtle py-12 sm:py-16">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
				<SectionHeading />
				<div className="mt-6 overflow-hidden rounded-card border border-border-subtle bg-discord-bg shadow-md md:flex md:h-[29rem] md:flex-col">
					<div className="flex min-h-0 flex-1">
						{wide && <ChannelSidebar />}
						{wide && (
							<div className="flex min-w-0 flex-1 flex-col">
								<div className="flex h-11 shrink-0 items-center gap-2 border-b border-discord-btn-active px-4">
									<Hash size={15} className="shrink-0 text-discord-text-muted" aria-hidden />
									<span className="truncate text-sm font-semibold text-discord-text">수다방</span>
									<span className="h-3.5 w-px shrink-0 bg-discord-btn-active" aria-hidden />
									<span className="hidden min-w-0 truncate text-xs text-discord-text-muted sm:inline">시루 테스트 서버 · 운영진이 모인 채널</span>
								</div>
								<div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1">
									<AnimatePresence initial={false} mode="wait">
										<m.div
											key={stageKey}
											className="col-start-1 row-start-1 flex min-h-0 flex-col"
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0 }}
											transition={{ duration: 0.2 }}
										>
											{slot === FINALE_SLOT ? <FinaleStage onOpenDirectory={onOpenDirectory} /> : beat ? beat.preview : <BotJoinFeed />}
										</m.div>
									</AnimatePresence>
								</div>
								<div className="shrink-0 border-t border-discord-btn-active px-4 py-2.5">
									<div className="flex min-h-10 items-center rounded-control bg-discord-embed px-3 text-sm text-discord-text-muted">#수다방에 메시지 보내기</div>
								</div>
							</div>
						)}
						<MemberList
							sidebar={wide}
							gone={goneAt(slot)}
							footer={
								<Collapse open={slot === FINALE_SLOT}>
									<InviteButton className="mt-4 w-full" />
								</Collapse>
							}
						/>
					</div>
					{wide && (
						<div className="border-t border-border-subtle px-4 py-2.5">
							<div className="relative mx-auto h-10 max-w-xl">
								<AnimatePresence initial={false} mode="popLayout">
									{caption && (
										<m.div key={slot} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
											<p className="break-keep text-center text-sm font-semibold text-discord-text">{caption.title}</p>
											<p className="mt-1 break-keep text-center text-xs font-medium text-discord-text-muted">{caption.line}</p>
										</m.div>
									)}
								</AnimatePresence>
							</div>
						</div>
					)}
				</div>
				{!wide && (
					<div className="mt-6">
						<DirectoryLink onOpen={onOpenDirectory} />
					</div>
				)}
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
			<StoryStage onOpenDirectory={openDirectory} reducedMotion={reducedMotion} />
			<Collapse open={directoryOpen}>
				<div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6 sm:pb-28 lg:px-8">
					<FeatureDirectory />
				</div>
			</Collapse>
		</>
	);
}
