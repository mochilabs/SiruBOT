"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import { m, useReducedMotion, useTransform } from "framer-motion";
import { LayoutDashboard, MessageSquare } from "lucide-react";

import { slideConfigs } from "@/components/home/command-animation/data";
import { AUTOPLAY_SLIDES, DiscordCommandAnimation, type ShowcasePlayerSync } from "@/components/home/discord-command-animation";
import { useDemoPlayback } from "@/components/home/hero-demo-playback";
import { HeroSideCards } from "@/components/home/hero-side-cards";
import { HeroDashboardStage } from "@/components/home/hero-stage-dashboard";
import { PILL_SWITCH_GROUP, pillSwitchItem } from "@/components/home/pill-switch";
import { motionSlow } from "@/components/motion/durations";
import { usePointerParallax } from "@/hooks/use-pointer-parallax";
import { useMinWidth } from "@/hooks/use-window-class";
import { cn } from "@/lib/utils";

const TABS = [
	{ id: "discord", label: "Discord", icon: MessageSquare },
	{ id: "dashboard", label: "웹 대시보드", icon: LayoutDashboard },
] as const;

type HeroStageTab = (typeof TABS)[number]["id"];
type HeroStagePauseReason = "pointer" | "focus" | "manual";

const ROTATE_MS = 8500;
const STAGE_PARALLAX_PX = 6;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

// 뒤 카드는 오른쪽 위로 비켜 서고, 앞 카드는 그 위를 덮어요. 두 카드의 크기는 항상 같아요.
const FRONT = { x: 0, y: 0, scale: 1 };
const BACK_WIDE = { x: 28, y: -28, scale: 0.985 };
const BACK_NARROW = { x: 14, y: -14, scale: 0.99 };

export function HeroCompositeStage() {
	const [tab, setTab] = useState<HeroStageTab>("discord");
	const [slide, setSlide] = useState<number>(AUTOPLAY_SLIDES[0]!);
	const [pauseReasons, setPauseReasons] = useState<ReadonlySet<HeroStagePauseReason>>(() => new Set());
	const tabRefs = useRef(new Map<HeroStageTab, HTMLButtonElement>());
	const shouldReduce = Boolean(useReducedMotion());
	const isWide = useMinWidth("sm");
	const { ref, inView } = useInView({ threshold: 0.2 });

	const rotationEnabled = pauseReasons.size === 0 && !shouldReduce;
	const demoRunning = inView && !shouldReduce;
	const parallax = usePointerParallax(inView);
	const stageX = useTransform(parallax.x, (value) => value * -STAGE_PARALLAX_PX);
	const stageY = useTransform(parallax.y, (value) => value * -STAGE_PARALLAX_PX);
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
		if (!rotationEnabled || !inView) return undefined;
		const timer = window.setTimeout(() => {
			setTab((current) => TABS[(TABS.findIndex((item) => item.id === current) + 1) % TABS.length].id);
		}, ROTATE_MS);
		return () => window.clearTimeout(timer);
	}, [rotationEnabled, inView, tab]);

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
			className="relative mx-auto w-full xl:max-w-5xl xl:[--hero-card-outset:min(13rem,calc((100vw-64rem)/2-1.5rem))]"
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
			<m.div style={{ x: stageX, y: stageY }} className="relative h-[30rem] sm:h-[32rem]">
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
							}}
							style={{ zIndex: isFront ? 2 : 1 }}
							className={cn(
								"absolute bottom-0 left-0 right-3.5 top-3.5 origin-top-right overflow-hidden rounded-card shadow-xl transition-colors duration-slow sm:right-7 sm:top-7",
								"bg-surface-1",
							)}
						>
							<div className={cn("absolute inset-0 transition-opacity duration-slow", !isFront && "opacity-55")}>
								{item.id === "discord" ? (
									<DiscordCommandAnimation
										activeSlide={slide}
										active={demoRunning && isFront}
										className="h-full w-full max-w-none rounded-none shadow-none ring-0 [&>div.flex-1>div:nth-child(2)]:min-h-0 [&>div.flex-1>div:nth-child(2)]:flex-1 [&>div.flex-1>div:nth-child(2)]:max-h-none"
										playerSync={playerSync}
										onSelectSlide={setSlide}
										onUserInteract={() => updatePauseReason("manual", true)}
										onDone={() => {
											if (!demoRunning || !isFront) return;
											setSlide((current) => {
												const index = AUTOPLAY_SLIDES.indexOf(current);
												return AUTOPLAY_SLIDES[(index + 1) % AUTOPLAY_SLIDES.length]!;
											});
										}}
									/>
								) : (
									<HeroDashboardStage active={demoRunning && isFront} />
								)}
							</div>
						</m.div>
					);
				})}
				<HeroSideCards scene={tab === "dashboard" ? "dashboard" : slideConfigs[slide]!.id} parallax={parallax} />
			</m.div>
			<div role="tablist" aria-label="시루 미리보기" className={cn(PILL_SWITCH_GROUP, "relative z-30 mx-auto mt-4")} onKeyDown={onTabKeyDown}>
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
							className={pillSwitchItem(selected, "bg-surface-2")}
						>
							{selected && (
								<span
									key={tab}
									aria-hidden
									className="absolute inset-0 origin-left bg-accent"
									style={rotationEnabled && inView ? { animation: `toast-progress ${ROTATE_MS}ms linear reverse forwards` } : undefined}
								/>
							)}
							<item.icon size={14} aria-hidden className="relative" />
							<span className="relative whitespace-nowrap">{item.label}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}
