"use client";

import { type ReactNode, type Ref, useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, LayoutGroup, m } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { CalendarCheck2, ChevronDown, Dices, PartyPopper, ShieldCheck, Ticket, Users, Volume2 } from "lucide-react";

import { FADE, POP, SPATIAL, TILE_VARIANTS } from "@/components/home/bot-showcase/motion";
import { RollingCount } from "@/components/home/bot-showcase/rolling-count";
import { StatusDot } from "@/components/primitives/status-dot";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

export type ShowcaseCategory = "manage" | "events" | "play";

interface Bot {
	id: string;
	name: string;
	skill: string;
	activity: string;
	icon: LucideIcon;
	category: ShowcaseCategory;
}

const BOTS: readonly Bot[] = [
	{ id: "roles", name: "역할 봇", skill: "역할 패널", activity: "역할 패널 지키는 중", icon: ShieldCheck, category: "manage" },
	{ id: "ticket", name: "티켓 봇", skill: "문의 티켓", activity: "문의 기다리는 중", icon: Ticket, category: "manage" },
	{ id: "voice", name: "음성방 봇", skill: "임시 음성방", activity: "음성방 3개 관리 중", icon: Volume2, category: "manage" },
	{ id: "giveaway", name: "추첨 봇", skill: "추첨", activity: "추첨 1개 진행 중", icon: PartyPopper, category: "events" },
	{ id: "attendance", name: "출석 봇", skill: "출석", activity: "오늘 12명 출석", icon: CalendarCheck2, category: "events" },
	{ id: "games", name: "게임 봇", skill: "미니게임", activity: "주사위 굴리는 중", icon: Dices, category: "play" },
];

const MEMBERS = [
	{ name: "하늘", initial: "하", status: "ready", activity: "음악 듣는 중" },
	{ name: "별", initial: "별", status: "ready", activity: null },
	{ name: "달", initial: "달", status: "idle", activity: null },
	{ name: "구름", initial: "구", status: "ready", activity: "게임 하는 중" },
	{ name: "바다", initial: "바", status: "idle", activity: null },
] as const;

const INTRO_MS = 2200;
const ROW_HEIGHT = 48;
const STAGGER_S = 0.04;
const CHIP_DELAY_S = 0.3;
const FINALE_MS = 4800;
/** Members follow the bots up one after another, a beat behind the first bot leaving. */
const FOLLOW_DELAY_S = 0.08;
const FOLLOW_STAGGER_S = 0.035;

// Alternates between every bot listed and all of them absorbed into Siru at once.
export function useAbsorbStory(active: boolean, reduced: boolean) {
	const [absorbed, setAbsorbed] = useState(false);

	useEffect(() => {
		if (!active || reduced) return;
		const timer = setTimeout(() => setAbsorbed(!absorbed), absorbed ? FINALE_MS : INTRO_MS);
		return () => clearTimeout(timer);
	}, [active, reduced, absorbed]);

	return reduced || absorbed;
}

function AppBadge() {
	return <span className="shrink-0 rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>;
}

function GroupHeader({ label, count, delay = 0 }: { label: string; count: number; delay?: number }) {
	return (
		<m.h4 layout="position" transition={{ ...SPATIAL, delay }} className="flex items-center gap-1 px-2 pb-1 pt-4 text-2xs font-semibold text-discord-text-muted first:pt-1">
			{label}
			<span aria-hidden>—</span>
			<RollingCount count={count} className="h-3.5 min-w-2 leading-3.5" />
		</m.h4>
	);
}

function MemberAvatar({ children, status = "ready" }: { children: ReactNode; status?: "ready" | "idle" }) {
	return (
		<span aria-hidden className="relative size-8 shrink-0">
			<span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-full bg-discord-btn-active text-discord-text-muted">{children}</span>
			<StatusDot status={status} size="md" className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-discord-embed" />
		</span>
	);
}

// Bot rows fly up into Siru's row (index 0) rather than morphing into chips, which stretched their text.
// Per-value transitions don't inherit a shared delay, so each one carries its own.
function staggered(delay: number, fadeDelay = delay) {
	return { y: { ...SPATIAL, delay }, scale: { ...SPATIAL, delay }, opacity: { duration: 0.25, ease: "easeIn", delay: fadeDelay } } as const;
}

const BOT_ROW_VARIANTS = {
	tucked: (index: number) => ({ opacity: 0, y: -(index + 1) * ROW_HEIGHT, scale: 0.6, transition: staggered(index * STAGGER_S, index * STAGGER_S + 0.12) }),
	listed: (index: number) => ({ opacity: 1, y: 0, scale: 1, transition: staggered(index * STAGGER_S) }),
};

const CHIP_VARIANTS = {
	hidden: { opacity: 0, scale: 0.6 },
	shown: (index: number) => {
		const delay = CHIP_DELAY_S + index * STAGGER_S;
		return { opacity: 1, scale: 1, transition: { scale: { ...POP, delay }, opacity: { ...FADE, delay } } };
	},
};

// popLayout pops the leaving row out of the flow at once, so it needs the row's DOM node.
function BotRow({ bot, index, ref }: { bot: Bot; index: number; ref?: Ref<HTMLLIElement> }) {
	const Icon = bot.icon;
	return (
		<m.li
			ref={ref}
			layout="position"
			custom={index}
			variants={BOT_ROW_VARIANTS}
			initial="tucked"
			animate="listed"
			exit="tucked"
			className="flex origin-left items-center gap-2.5 rounded-control px-2 py-1"
		>
			<MemberAvatar>
				<Icon size={14} />
			</MemberAvatar>
			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-1.5">
					<span className="truncate text-sm font-medium text-discord-text-muted">{bot.name}</span>
					<AppBadge />
				</div>
				<p className="truncate text-2xs text-discord-text-muted">{bot.activity}</p>
			</div>
		</m.li>
	);
}

function SiruRow({ absorbed }: { absorbed: readonly Bot[] }) {
	return (
		<m.li layout transition={SPATIAL} className="relative z-10 rounded-control bg-discord-btn-active px-2 py-1.5">
			<div className="flex items-center gap-2.5">
				<MemberAvatar>
					<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="32px" className="object-cover" />
				</MemberAvatar>
				<div className="min-w-0 flex-1">
					<div className="flex items-center gap-1.5">
						<span className="truncate text-sm font-semibold text-discord-text">시루</span>
						<AppBadge />
					</div>
					<AnimatePresence mode="popLayout" initial={false}>
						<m.p
							key={absorbed.length}
							initial={{ opacity: 0, y: 4 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0, y: -4 }}
							transition={{ y: SPATIAL, opacity: FADE }}
							className="truncate text-2xs text-discord-text-muted"
						>
							{absorbed.length > 0 ? `${absorbed.length}가지 일 하는 중` : "음악 틀어 주는 중"}
						</m.p>
					</AnimatePresence>
				</div>
			</div>
			<AnimatePresence initial={false}>
				{absorbed.length > 0 && (
					<m.ul
						key="chips"
						initial={{ height: 0 }}
						animate={{ height: "auto" }}
						exit={{ height: 0, opacity: 0 }}
						transition={{ height: SPATIAL, opacity: FADE }}
						className="grid grid-cols-[repeat(3,max-content)] gap-x-1 overflow-hidden pl-10"
					>
						{absorbed.map((bot, index) => {
							const Icon = bot.icon;
							return (
								<m.li
									key={bot.id}
									custom={index}
									variants={CHIP_VARIANTS}
									initial="hidden"
									animate="shown"
									className="mt-1.5 flex min-w-0 items-center gap-1 rounded-full bg-discord-embed px-2 py-0.5 text-2xs font-semibold text-discord-text"
								>
									<Icon size={11} className="shrink-0 text-discord-text-muted" />
									<span className="truncate">{bot.skill}</span>
								</m.li>
							);
						})}
					</m.ul>
				)}
			</AnimatePresence>
		</m.li>
	);
}

function HumanRow({ member, index }: { member: (typeof MEMBERS)[number]; index: number }) {
	return (
		<m.li
			layout="position"
			transition={{ ...SPATIAL, delay: FOLLOW_DELAY_S + (index + 1) * FOLLOW_STAGGER_S }}
			className="flex items-center gap-2.5 rounded-control px-2 py-1"
		>
			<MemberAvatar status={member.status}>
				<span className="text-xs font-bold text-discord-text">{member.initial}</span>
			</MemberAvatar>
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-medium text-discord-text-muted">{member.name}</p>
				{member.activity && <p className="truncate text-2xs text-discord-text-muted">{member.activity}</p>}
			</div>
		</m.li>
	);
}

export function ConsolidationTile({ absorbedAll, className }: { absorbedAll: boolean; className?: string }) {
	const absorbed = absorbedAll ? BOTS : [];
	const staying = absorbedAll ? [] : BOTS;
	const botCount = staying.length + 1;

	return (
		<m.li
			variants={TILE_VARIANTS}
			className={cn("flex min-w-0 flex-col overflow-hidden rounded-card bg-discord-embed", className)}
			aria-label="서버 멤버 목록 목업"
		>
			<div className="flex h-12 shrink-0 items-center gap-2 border-b border-discord-btn-active px-4">
				<span className="relative size-5 shrink-0 overflow-hidden rounded-full">
					<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="20px" className="object-cover" />
				</span>
				<span className="truncate text-sm font-bold text-discord-text">새벽 음감회</span>
				<ChevronDown size={14} className="shrink-0 text-discord-text-muted" aria-hidden />
				<Users size={16} className="ml-auto shrink-0 text-discord-text" aria-hidden />
			</div>

			{/* The list is absolutely placed so its shrinking rows never resize the bento grid. */}
			<div className="relative min-h-96 flex-1">
				<div className="absolute inset-0 overflow-hidden px-2 py-2">
				<LayoutGroup>
					<GroupHeader label="앱" count={botCount} />
					<ul className="relative flex flex-col gap-0.5">
						<SiruRow absorbed={absorbed} />
						<AnimatePresence initial={false} mode="popLayout">
							{staying.map((bot, index) => (
								<BotRow key={bot.id} bot={bot} index={index} />
							))}
						</AnimatePresence>
					</ul>
					<GroupHeader label="온라인" count={MEMBERS.length} delay={FOLLOW_DELAY_S} />
					<ul className="flex flex-col gap-0.5">
						{MEMBERS.map((member, index) => (
							<HumanRow key={member.name} member={member} index={index} />
						))}
					</ul>
				</LayoutGroup>
				</div>
			</div>

		</m.li>
	);
}
