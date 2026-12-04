"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import { m, useReducedMotion } from "framer-motion";
import { LayoutDashboard, MessageSquare } from "lucide-react";

import { DiscordCommandAnimation, type ShowcasePlayerSync } from "@/components/home/discord-command-animation";
import { useDemoPlayback } from "@/components/home/hero-demo-playback";
import { HeroDashboardStage } from "@/components/home/hero-stage-dashboard";
import { motionBase, motionSlow } from "@/components/motion/durations";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

const TABS = [
	{ id: "discord", label: "Discord", icon: MessageSquare },
	{ id: "dashboard", label: "웹 대시보드", icon: LayoutDashboard },
] as const;

type HeroStageTab = (typeof TABS)[number]["id"];
type HeroStagePauseReason = "pointer" | "focus" | "manual";

const COMMAND_SLIDES = [1, 0, 2, 3] as const;
const ROTATE_MS = 8500;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

// 뒤로 물러난 카드는 오른쪽 위로 비켜 서고, 앞 카드는 그 위를 덮어요. 두 카드의 크기는 항상 같아요.
const FRONT = { x: 0, y: 0, scale: 1, opacity: 1 };
const BACK_WIDE = { x: 14, y: -14, scale: 0.94, opacity: 0.5 };
const BACK_NARROW = { x: 10, y: -10, scale: 0.96, opacity: 0.5 };

export function HeroCompositeStage() {
	const [tab, setTab] = useState<HeroStageTab>("discord");
	const [slide, setSlide] = useState<number>(COMMAND_SLIDES[0]);
	const [pauseReasons, setPauseReasons] = useState<ReadonlySet<HeroStagePauseReason>>(() => new Set());
	const tabRefs = useRef(new Map<HeroStageTab, HTMLButtonElement>());
	const shouldReduce = Boolean(useReducedMotion());
	const isWide = useMediaQuery("(min-width: 640px)");
	const { ref, inView } = useInView({ threshold: 0.2 });

	const autoPlaying = pauseReasons.size === 0 && !shouldReduce;
	const playback = useDemoPlayback(inView, shouldReduce);

	const updatePauseReason = (reason: HeroStagePauseReason, paused: boolean) => {
		setPauseReasons((current) => {
			if (current.has(reason) === paused) return current;
			const next = new Set(current);
			if (paused) next.add(reason);
			else next.delete(reason);
			return next;
		});
	};

	const selectTab = (next: HeroStageTab) => {
		setTab(next);
		updatePauseReason("manual", true);
	};

	useEffect(() => {
		if (!autoPlaying || !inView) return undefined;
		const timer = window.setTimeout(() => {
			setTab((current) => TABS[(TABS.findIndex((item) => item.id === current) + 1) % TABS.length].id);
		}, ROTATE_MS);
		return () => window.clearTimeout(timer);
	}, [autoPlaying, inView, tab]);

	const onTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const currentIndex = TABS.findIndex((item) => item.id === tab);
		const nextIndex =
			event.key === "ArrowRight"
				? (currentIndex + 1) % TABS.length
				: event.key === "ArrowLeft"
					? (currentIndex - 1 + TABS.length) % TABS.length
					: event.key === "Home"
						? 0
						: event.key === "End"
							? TABS.length - 1
							: null;
		if (nextIndex === null) return;
		event.preventDefault();
		const next = TABS[nextIndex].id;
		selectTab(next);
		tabRefs.current.get(next)?.focus();
	};

	const playerSync: ShowcasePlayerSync = {
		trackIdx: playback.trackIndex,
		isPlaying: playback.playing,
		progressPct: playback.progress,
		liked: playback.liked,
		onSelectTrack: playback.selectTrack,
		onTogglePlay: playback.togglePlay,
		onStop: playback.stop,
		onToggleLike: playback.toggleLike,
		onSeekPct: (pct) => playback.seekPct(pct),
	};

	return (
		<div
			ref={ref}
			className="relative mx-auto w-full max-w-5xl"
			onPointerEnter={() => updatePauseReason("pointer", true)}
			onPointerLeave={() => updatePauseReason("pointer", false)}
			onFocusCapture={() => updatePauseReason("focus", true)}
			onBlurCapture={(event) => {
				const nextTarget = event.relatedTarget;
				if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
				updatePauseReason("focus", false);
			}}
			onPointerDownCapture={() => updatePauseReason("manual", true)}
			onKeyDownCapture={(event) => {
				if (event.key !== "Tab") updatePauseReason("manual", true);
			}}
		>
			<div className="mb-4 flex items-center gap-2 px-0.5">
				<div role="tablist" aria-label="시루 미리보기" className="flex min-w-0 gap-1" onKeyDown={onTabKeyDown}>
					{TABS.map((item) => {
						const selected = item.id === tab;
						return (
							<button
								key={item.id}
								ref={(node) => {
									if (node) tabRefs.current.set(item.id, node);
									else tabRefs.current.delete(item.id);
								}}
								type="button"
								role="tab"
								id={`hero-tab-${item.id}`}
								aria-selected={selected}
								aria-controls={`hero-panel-${item.id}`}
								tabIndex={selected ? 0 : -1}
								onClick={() => selectTab(item.id)}
								className={cn(
									"inline-flex cursor-pointer items-center gap-1.5 rounded-control px-2.5 py-1.5 text-xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
									selected
										? "bg-surface-2 text-foreground shadow-sm ring-1 ring-border-subtle"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								<item.icon size={14} aria-hidden />
								<span className="whitespace-nowrap">{item.label}</span>
							</button>
						);
					})}
				</div>
			</div>

			<div className="relative h-[30rem] sm:h-[32rem]">
				{TABS.map((item) => {
					const isFront = item.id === tab;
					return (
						<m.div
							key={item.id}
							role="tabpanel"
							id={`hero-panel-${item.id}`}
							aria-labelledby={`hero-tab-${item.id}`}
							aria-hidden={!isFront}
							inert={!isFront}
							initial={false}
							animate={isFront ? FRONT : isWide ? BACK_WIDE : BACK_NARROW}
							transition={{
								duration: shouldReduce ? 0 : motionSlow,
								ease: EASE_OUT,
								opacity: { duration: shouldReduce ? 0 : motionBase, ease: EASE_OUT },
							}}
							onClick={() => {
								if (!isFront) selectTab(item.id);
							}}
							style={{ zIndex: isFront ? 2 : 1 }}
							className={cn(
								"absolute left-0 top-3.5 right-3.5 bottom-0 origin-top-right overflow-hidden rounded-card bg-surface-1 shadow-xl ring-1 ring-border-subtle sm:top-[14px] sm:right-[14px]",
								!isFront && "cursor-pointer",
							)}
						>
							{/* 뒤 카드는 투명도로 가라앉히고, 앞 카드만 보이도록 위에 겹쳐요. */}
							<div className="absolute inset-0">
								{item.id === "discord" ? (
									<DiscordCommandAnimation
										activeSlide={slide}
										active={autoPlaying && isFront}
										hideSidebar
										className="h-full w-full max-w-none rounded-none shadow-none ring-0 [&>div.flex-1>div:nth-child(2)]:min-h-0 [&>div.flex-1>div:nth-child(2)]:flex-1 [&>div.flex-1>div:nth-child(2)]:max-h-none"
										playerSync={playerSync}
										onSelectSlide={setSlide}
										onUserInteract={() => updatePauseReason("manual", true)}
										onDone={() => {
											if (!autoPlaying) return;
											setSlide((current) => {
												const index = COMMAND_SLIDES.indexOf(current as (typeof COMMAND_SLIDES)[number]);
												return COMMAND_SLIDES[(index + 1) % COMMAND_SLIDES.length];
											});
										}}
									/>
								) : (
									<HeroDashboardStage playback={playback} reduceMotion={shouldReduce || !isFront} />
								)}
							</div>
						</m.div>
					);
				})}
			</div>
		</div>
	);
}
