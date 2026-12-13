"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { BarChart3, Bell, CalendarClock, Headphones, Image as ImageIcon, type LucideIcon, Tags, Ticket } from "lucide-react";

import { useHomeTracks } from "@/components/home/home-tracks-context";
import { CURSOR_PRESS_MS, HIDDEN_CURSOR, MockCursor, type MockCursorState, pointInside } from "@/components/home/mock-cursor";
import { M3_EASE, M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

// 실제 대시보드를 그대로 쓰지 않고, 설정 화면의 뼈대만 남겨 장면을 돌려 보여줘요.
const SCENES = [
	{ id: "music", label: "음악", icon: Headphones, hint: "바꾸면 Discord에 바로 반영돼요" },
	{ id: "stats", label: "통계", icon: BarChart3, hint: "우리 서버가 많이 들은 곡과 날짜" },
	{ id: "greeting", label: "환영 카드", icon: ImageIcon, hint: "새 멤버가 들어오면 카드로 반겨요" },
	{ id: "roles", label: "역할 패널", icon: Tags, hint: "버튼 한 번으로 역할을 받아 가요" },
	{ id: "ticket", label: "티켓", icon: Ticket, hint: "문의는 비공개 채널에서 1:1로" },
	{ id: "scheduled", label: "예약 메시지", icon: CalendarClock, hint: "정해 둔 시간에 시루가 대신 보내요" },
	{ id: "alerts", label: "소식 알림", icon: Bell, hint: "방송과 새 영상을 웹훅으로 알려요" },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon; hint: string }[];

type SceneId = (typeof SCENES)[number]["id"];

const STEP_MS = 1300;
const STEPS_PER_SCENE = 5;
const EASE = M3_EASE.effectsDefault;

function MockSwitch({ on, cursor }: { on: boolean; cursor?: string }) {
	return (
		<span data-cursor={cursor} className={cn("relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-effects-fast ease-effects-fast", on ? "bg-primary-control" : "bg-surface-3")}>
			<span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform duration-spatial-fast ease-spatial-fast", on ? "translate-x-4.5" : "translate-x-0.5")} />
		</span>
	);
}

function SettingRow({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
	return (
		<div className="flex items-center justify-between gap-4 border-t border-border-subtle py-4 first:border-t-0 first:pt-0">
			<div className="min-w-0">
				<p className="text-sm font-semibold text-foreground">{label}</p>
				<p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>
			</div>
			{children}
		</div>
	);
}

const TRANSITIONS = ["끄기", "크로스페이드", "자동 믹스"] as const;

function MusicScene({ step }: { step: number }) {
	const volume = step >= 2 ? 80 : 55;
	return (
		<div>
			<SettingRow label="곡 전환 방식" hint="곡과 곡 사이를 이어요">
				<div className="flex gap-1.5">
					{TRANSITIONS.map((mode, index) => (
						<span
								key={mode}
								data-cursor={index === 2 ? "music-1" : undefined}
								className={cn(
								"whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold transition-colors duration-base",
								(step >= 1 ? 2 : 0) === index ? "bg-accent text-accent-foreground" : "bg-surface-2 text-muted-foreground",
								index === 1 && "@max-2xl:hidden",
							)}
						>
							{mode}
						</span>
					))}
				</div>
			</SettingRow>
			<SettingRow label="음악 볼륨" hint="새로 재생할 때의 음량">
				<div className="flex w-36 items-center gap-3">
					<span data-cursor="music-2" className="relative h-1.5 flex-1 rounded-full bg-surface-3">
						<span className="absolute inset-y-0 left-0 rounded-full bg-primary-control transition-[width] duration-slow" style={{ width: `${volume}%` }} />
					</span>
					<span className="w-8 text-right text-xs tabular-nums text-muted-foreground">{volume}%</span>
				</div>
			</SettingRow>
			<SettingRow label="관련곡 자동 추천" hint="대기열이 끝나면 비슷한 곡을 이어요">
				<MockSwitch on={step >= 3} cursor="music-3" />
			</SettingRow>
			<SettingRow label="무음 스킵" hint="곡 앞뒤의 조용한 구간을 건너뛰어요">
				<MockSwitch on={step >= 4} cursor="music-4" />
			</SettingRow>
		</div>
	);
}

const GREETING = "님, 우리 서버에 온 걸 환영해요";

function GreetingScene({ step }: { step: number }) {
	const typed = GREETING.slice(0, Math.round((Math.min(step, 3) / 3) * GREETING.length));
	return (
		<div className="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
			<div className="space-y-4">
				<div>
					<p className="text-xs font-semibold text-muted-foreground">환영 문구</p>
					<p data-cursor="greeting-1" className="mt-1.5 min-h-9 rounded-control bg-surface-2 px-3 py-2 text-sm text-foreground shadow-control-boundary">
						{"{멤버}"}
						{typed}
						<span className="ml-px inline-block h-[0.9em] w-[2px] translate-y-[0.1em] bg-foreground/70" />
					</p>
				</div>
				<div>
					<p className="text-xs font-semibold text-muted-foreground">배경</p>
					<div className="mt-1.5 flex gap-1.5">
						{["노을", "밤하늘", "GIF"].map((label, index) => (
							<span
									key={label}
									data-cursor={index === 1 ? "greeting-4" : undefined}
									className={cn(
									"rounded-control-inner px-2.5 py-1 text-xs font-semibold transition-colors duration-base",
									(step >= 4 ? 1 : 0) === index ? "bg-accent text-accent-foreground" : "bg-surface-2 text-muted-foreground",
								)}
							>
								{label}
							</span>
						))}
					</div>
				</div>
			</div>
			<div
				className={cn(
					"relative flex min-h-36 items-center gap-3 overflow-hidden rounded-control p-4 transition-colors duration-slow",
					step >= 4 ? "bg-stage-night" : "bg-stage-sunset",
				)}
			>
				<span className="size-12 shrink-0 rounded-full bg-white/80 ring-2 ring-white/30" />
				<div className="min-w-0">
					<p className="text-xs font-semibold text-white/70">새 멤버</p>
					<p className="mt-0.5 break-keep text-sm font-bold text-white">서름{typed || "님"}</p>
				</div>
			</div>
		</div>
	);
}

const PLAYS_BY_DAY = [
	{ day: "월", plays: 142 },
	{ day: "화", plays: 168 },
	{ day: "수", plays: 121 },
	{ day: "목", plays: 189 },
	{ day: "금", plays: 236 },
	{ day: "토", plays: 274 },
	{ day: "일", plays: 154 },
] as const;
const MAX_PLAYS = 274;

function StatsScene({ step }: { step: number }) {
	const topTracks = useHomeTracks();
	const topPlays = Math.max(1, ...topTracks.map((track) => track.plays));
	const grown = step >= 1;
	return (
		<div className="grid gap-6 @2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
			<div>
				<dl className="flex gap-8">
					<div>
						<dt className="text-xs text-muted-foreground">총 재생</dt>
						<dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">1,284곡</dd>
					</div>
					<div>
						<dt className="text-xs text-muted-foreground">재생한 날</dt>
						<dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">7일</dd>
					</div>
				</dl>
				<div className="mt-4 flex h-28 items-end gap-2">
					{PLAYS_BY_DAY.map(({ day, plays }, index) => (
						<div key={day} className="flex flex-1 flex-col items-center gap-1.5">
							<span className="flex h-24 w-full items-end">
								<span
									className={cn(
										"w-full origin-bottom rounded-t-[4px] transition-transform duration-slow ease-standard",
										index === 5 ? "bg-primary-control" : "bg-surface-3",
									)}
									style={{ height: `${(plays / MAX_PLAYS) * 100}%`, transform: `scaleY(${grown ? 1 : 0.08})`, transitionDelay: `${index * 40}ms` }}
								/>
							</span>
							<span className="text-2xs text-muted-foreground">{day}</span>
						</div>
					))}
				</div>
			</div>
			<ol className="space-y-3 @max-2xl:hidden">
				{topTracks.map((track, index) => (
					<li key={track.title}>
						<div className="flex items-baseline justify-between gap-3 text-sm">
							<span className="min-w-0 truncate font-semibold text-foreground">{track.title}</span>
							<span className="shrink-0 text-xs tabular-nums text-muted-foreground">{track.plays}회</span>
						</div>
						<p className="truncate text-xs text-muted-foreground">{track.artist}</p>
						<span className="mt-1.5 block h-1 rounded-full bg-surface-3">
							<span
								className="block h-full rounded-full bg-muted-foreground/50 transition-[width] duration-slow"
								style={{ width: step >= Math.min(2 + index, STEPS_PER_SCENE - 1) ? `${(track.plays / topPlays) * 100}%` : "0%" }}
							/>
						</span>
					</li>
				))}
			</ol>
		</div>
	);
}

const PANEL_ROLES = [
	{ name: "신곡 알림", color: "var(--primary)" },
	{ name: "방송 알림", color: "var(--info)" },
	{ name: "새벽 감상회", color: "var(--discord-light)" },
] as const;

function RolesScene({ step }: { step: number }) {
	const roles = step >= 2 ? PANEL_ROLES : PANEL_ROLES.slice(0, 2);
	return (
		<div className="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
			<ul className="space-y-0.5 @max-2xl:hidden">
				{roles.map((role, index) => (
					<li
						key={role.name}
						className={cn(
							"flex items-center gap-2.5 rounded-row px-3 py-2.5 text-sm text-foreground transition-colors duration-base",
							index === 2 && step < 4 && "bg-surface-2",
						)}
					>
						<span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: role.color }} />
						<span className="font-medium">@{role.name}</span>
					</li>
				))}
				<li data-cursor="roles-2" className="px-3 py-2.5 text-sm text-muted-foreground">+ 역할 추가</li>
			</ul>
			<div className="flex flex-col gap-3 rounded-control bg-discord-embed p-4 ring-1 ring-border-subtle">
				<div className="border-l-4 border-primary pl-3">
					<p className="text-sm font-bold text-discord-text">알림 역할</p>
					<p className="mt-1 text-xs text-discord-text-muted">받고 싶은 알림을 눌러 주세요</p>
				</div>
				<div className="flex flex-wrap gap-1.5">
					<AnimatePresence initial={false}>
						{roles.map((role) => (
							<m.span
								key={role.name}
								data-cursor={role.name === "신곡 알림" ? "roles-3" : undefined}
								layout
								initial={{ opacity: 0, scale: 0.9 }}
								animate={{ opacity: 1, scale: 1 }}
								transition={{
								y: M3_SPRING.expressive.defaultSpatial,
								opacity: M3_SPRING.expressive.defaultEffects,
							}}
								className={cn(
									"inline-flex h-8 items-center rounded-control bg-discord-btn-active px-3 text-xs font-medium text-discord-text",
									role.name === "신곡 알림" && step >= 3 && "bg-discord-voice",
								)}
							>
								{role.name}
							</m.span>
						))}
					</AnimatePresence>
				</div>
			</div>
		</div>
	);
}

const TICKETS = [
	{ id: "0041", owner: "새벽감성", age: "12분 전" },
	{ id: "0042", owner: "달빛토끼", age: "3분 전" },
	{ id: "0043", owner: "라운지손님", age: "방금" },
] as const;

function TicketScene({ step }: { step: number }) {
	const open = step >= 1 ? TICKETS : TICKETS.slice(0, 2);
	const closed = step >= 3;
	return (
		<div>
			<SettingRow label="티켓 생성 카테고리" hint="새 티켓 채널이 생기는 곳">
				<span className="text-sm text-muted-foreground">문의</span>
			</SettingRow>
			<SettingRow label="담당자 역할" hint="새 티켓을 볼 수 있어요">
				<span className="text-sm text-muted-foreground">@운영진</span>
			</SettingRow>
			<div className="border-t border-border-subtle pt-4">
				<p className="text-xs text-muted-foreground">
					열린 티켓 <span className="tabular-nums">{open.length - (closed ? 1 : 0)}</span>개
				</p>
				<ul className="mt-1">
					<AnimatePresence initial={false}>
						{open.map((ticket) => {
							const isClosed = closed && ticket.id === "0041";
							return (
								<m.li
									key={ticket.id}
									data-cursor={ticket.id === "0041" ? "ticket-3" : undefined}
									layout
									initial={{ opacity: 0, y: 8 }}
									animate={{ opacity: 1, y: 0 }}
									transition={{ duration: 0.35, ease: EASE }}
									className="flex items-center gap-3 py-2 text-sm"
								>
									<span className="font-mono text-xs text-muted-foreground">#{ticket.id}</span>
									<span className={cn("min-w-0 flex-1 truncate transition-colors duration-base", isClosed ? "text-muted-foreground line-through" : "text-foreground")}>
										{ticket.owner}
									</span>
									<span className="shrink-0 text-xs text-muted-foreground">{isClosed ? "마감" : ticket.age}</span>
								</m.li>
							);
						})}
					</AnimatePresence>
				</ul>
			</div>
		</div>
	);
}

const SCHEDULES = [
	{ when: "12월 6일 09:00", repeat: "매일", text: "출석 체크 안내", channel: "#일반" },
	{ when: "12월 6일 22:00", repeat: "매주", text: "음악 감상회 공지", channel: "#공지" },
	{ when: "12월 24일 20:00", repeat: "한 번", text: "크리스마스 이벤트", channel: "#이벤트" },
] as const;

function ScheduledScene({ step }: { step: number }) {
	const visible = step >= 1 ? SCHEDULES : SCHEDULES.slice(0, 2);
	return (
		<ul className="space-y-0.5">
			<AnimatePresence initial={false}>
				{visible.map((item, index) => {
					const isNew = index === 2;
					return (
						<m.li
							key={item.text}
							layout
							initial={{ opacity: 0, y: 8 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ duration: 0.35, ease: EASE }}
							className={cn("flex items-center gap-3 rounded-row px-3 py-3", isNew && step < 4 && "bg-surface-2")}
						>
							<span className="w-28 shrink-0 text-xs tabular-nums text-muted-foreground @max-2xl:w-20">{item.when}</span>
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-semibold text-foreground">{item.text}</p>
								<p className="text-xs text-muted-foreground">{item.channel}에 보내요</p>
							</div>
							<span className="shrink-0 text-xs text-muted-foreground">{item.repeat}</span>
						</m.li>
					);
				})}
			</AnimatePresence>
			<li data-cursor="scheduled-1" className="px-3 py-2.5 text-sm text-muted-foreground">+ 새 예약</li>
		</ul>
	);
}

const ALERTS = [
	{ source: "YouTube", detail: "새 영상", channel: "#소식" },
	{ source: "Twitch", detail: "방송 시작", channel: "#방송-알림" },
	{ source: "치지직", detail: "방송 시작", channel: "#방송-알림" },
] as const;

function AlertsScene({ step }: { step: number }) {
	const visible = step >= 1 ? ALERTS : ALERTS.slice(0, 2);
	return (
		<ul className="space-y-0.5">
			<AnimatePresence initial={false}>
				{visible.map((alert, index) => {
					const isNew = index === 2;
					return (
						<m.li
							key={alert.source}
							layout
							initial={{ opacity: 0, y: 8 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0 }}
							transition={{ duration: 0.35, ease: EASE }}
							className={cn("flex items-center gap-3 rounded-row px-3 py-3", isNew && step >= 1 && step < 4 && "bg-surface-2")}
						>
							<span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-surface-2 text-xs font-bold text-muted-foreground">
								{alert.source.slice(0, 1)}
							</span>
							<div className="min-w-0 flex-1">
								<p className="text-sm font-semibold text-foreground">
									{alert.source} {alert.detail}
								</p>
								<p className="text-xs text-muted-foreground">{alert.channel}에 알려요</p>
							</div>
							{isNew && step >= 1 && <span className="shrink-0 text-xs text-primary-text">추가됨</span>}
						</m.li>
					);
				})}
			</AnimatePresence>
			<li data-cursor="alerts-1" className="px-3 py-2.5 text-sm text-muted-foreground">+ 구독 추가</li>
		</ul>
	);
}

export function HeroDashboardStage({ active = true }: { active?: boolean }) {
	const [{ scene, step }, setDemo] = useState<{ scene: SceneId; step: number }>({ scene: "music", step: 0 });
	const [pinned, setPinned] = useState(false);

	useEffect(() => {
		if (!active) return undefined;
		const timer = window.setInterval(() => {
			setDemo((current) => {
				if (current.step < STEPS_PER_SCENE - 1) return { ...current, step: current.step + 1 };
				if (pinned) return { ...current, step: 0 };
				const index = SCENES.findIndex((item) => item.id === current.scene);
				return { scene: SCENES[(index + 1) % SCENES.length].id, step: 0 };
			});
		}, STEP_MS);
		return () => window.clearInterval(timer);
	}, [active, pinned]);

	const tabsRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const row = tabsRef.current;
		const tab = row?.querySelector<HTMLElement>(`[data-scene="${scene}"]`);
		if (!row || !tab || row.offsetParent === null) return;
		row.scrollTo({ left: tab.offsetLeft - row.clientWidth / 2 + tab.offsetWidth / 2, behavior: "smooth" });
	}, [scene]);

	const rootRef = useRef<HTMLDivElement>(null);
	const reduceMotion = useReducedMotion();
	const [cursor, setCursor] = useState<MockCursorState>(HIDDEN_CURSOR);
	useEffect(() => {
		const root = rootRef.current;
		const timers: number[] = [];
		const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
		if (!active || reduceMotion || !root) {
			at(0, () => setCursor((prev) => (prev.visible ? { ...prev, visible: false } : prev)));
			return () => timers.forEach(clearTimeout);
		}
		const visible = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)].find((el) => el.offsetParent !== null) ?? null;
		const nav = (id: SceneId) => visible(`aside [data-nav="${id}"]`);
		const target = (n: number) => (n === 0 ? nav(scene) : visible(`[data-cursor="${scene}-${n}"]`));
		const nextScene = SCENES[(SCENES.findIndex((item) => item.id === scene) + 1) % SCENES.length].id;

		at(0, () => {
			if (!target(step)) return;
			setCursor((prev) => (prev.visible ? { ...prev, pressed: true, tick: prev.tick + 1 } : prev));
			at(CURSOR_PRESS_MS, () => setCursor((prev) => ({ ...prev, pressed: false })));
		});
		// Wait out the scene's enter transition before measuring the next target.
		at(450, () => {
			const next = step < STEPS_PER_SCENE - 1 ? target(step + 1) : nav(pinned ? scene : nextScene);
			setCursor((prev) => (next ? { ...prev, ...pointInside(root, next), visible: true } : { ...prev, visible: false }));
		});
		return () => timers.forEach(clearTimeout);
	}, [active, reduceMotion, pinned, scene, step]);

	const choose = (next: SceneId) => {
		setCursor((prev) => ({ ...prev, visible: false }));
		setPinned(true);
		setDemo({ scene: next, step: 0 });
	};

	const current = SCENES.find((item) => item.id === scene) ?? SCENES[0];

	return (
		<div ref={rootRef} className="@container relative flex h-full w-full bg-background">
			<aside className="hidden w-52 shrink-0 flex-col gap-1 border-r border-border-subtle bg-surface-1 p-3 @2xl:flex">
				<div className="mb-3 flex items-center gap-2.5 px-2 py-1.5">
					<span className="flex size-8 items-center justify-center rounded-control bg-primary-control/15 text-sm font-bold text-primary-text">데</span>
					<div className="min-w-0">
						<p className="truncate text-sm font-semibold text-foreground">데모 서버</p>
						<p className="text-xs text-muted-foreground">멤버 128명</p>
					</div>
				</div>
				{SCENES.map((item) => {
					const selected = item.id === scene;
					return (
						<button
							key={item.id}
							type="button"
							data-nav={item.id}
							aria-pressed={selected}
							onClick={() => choose(item.id)}
							className={cn(
								"relative flex cursor-pointer items-center gap-2.5 rounded-row px-2.5 py-2 text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
								selected ? "text-foreground" : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
							)}
						>
							{selected && <m.span layoutId="hero-dashboard-nav" className="absolute inset-0 rounded-row bg-surface-2" transition={M3_SPRING.expressive.defaultSpatial} />}
							<item.icon size={16} aria-hidden className="relative" />
							<span className="relative">{item.label}</span>
						</button>
					);
				})}
			</aside>

			<div className="flex min-w-0 flex-1 flex-col">
				<div ref={tabsRef} className="flex gap-1 overflow-x-auto border-b border-border-subtle px-3 py-2 scrollbar-none @2xl:hidden">
					{SCENES.map((item) => (
						<button
							key={item.id}
							type="button"
							data-scene={item.id}
							aria-pressed={item.id === scene}
							onClick={() => choose(item.id)}
							className={cn(
								"shrink-0 cursor-pointer rounded-control px-2.5 py-1.5 text-xs font-semibold transition-colors duration-fast pointer-coarse:min-h-11",
								item.id === scene ? "bg-surface-2 text-foreground" : "text-muted-foreground",
							)}
						>
							{item.label}
						</button>
					))}
				</div>
				<div className="min-h-0 flex-1 overflow-hidden p-5 @2xl:p-8">
					<AnimatePresence mode="wait" initial={false}>
						<m.div
							key={scene}
							initial={{ opacity: 0, y: 8 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0, y: -8 }}
							transition={{
								y: M3_SPRING.expressive.defaultSpatial,
								opacity: M3_SPRING.expressive.defaultEffects,
							}}
						>
							<div className="mb-6">
								<p className="text-xl font-bold tracking-[-0.02em] text-foreground">{current.label}</p>
								<p className="mt-1 text-sm text-muted-foreground">{current.hint}</p>
							</div>
							<div className="rounded-card bg-surface-1 p-5 ring-1 ring-border-subtle">
								{scene === "music" && <MusicScene step={step} />}
								{scene === "stats" && <StatsScene step={step} />}
								{scene === "greeting" && <GreetingScene step={step} />}
								{scene === "roles" && <RolesScene step={step} />}
								{scene === "ticket" && <TicketScene step={step} />}
								{scene === "scheduled" && <ScheduledScene step={step} />}
								{scene === "alerts" && <AlertsScene step={step} />}
							</div>
						</m.div>
					</AnimatePresence>
				</div>
			</div>
			<MockCursor cursor={cursor} />
		</div>
	);
}
