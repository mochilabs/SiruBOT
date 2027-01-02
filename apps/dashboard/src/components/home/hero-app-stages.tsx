"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import { m, useReducedMotion } from "framer-motion";
import { Dices, LayoutDashboard, type LucideIcon, Mic, Music, Sparkles, Tags, UserPlus } from "lucide-react";

import { slideConfigs, type SlideId } from "@/components/home/command-animation/data";
import { DiscordCommandAnimation, type ShowcasePlayerSync } from "@/components/home/discord-command-animation";
import { useDemoPlayback } from "@/components/home/hero-demo-playback";
import { HeroSideCards } from "@/components/home/hero-side-cards";
import { HeroDashboardStage } from "@/components/home/hero-stage-dashboard";
import { motionSlow } from "@/components/motion/durations";
import { useCenteredActive } from "@/hooks/use-centered-active";
import { useMinWidth } from "@/hooks/use-window-class";
import { cn } from "@/lib/utils";

type HeroPanel = "discord" | "dashboard";

const PANELS: readonly HeroPanel[] = ["discord", "dashboard"];

interface HeroFeature {
	id: string;
	label: string;
	icon: LucideIcon;
	/** Discord examples that belong to this tab, shown in turn. None means the web dashboard. */
	slides: readonly SlideId[];
}

const FEATURES: readonly HeroFeature[] = [
	{ id: "music", label: "음악", icon: Music, slides: ["nowplaying", "play", "recommend", "queue", "playlist", "musicPanel"] },
	{ id: "greeting", label: "환영 인사", icon: UserPlus, slides: ["welcome", "goodbye"] },
	{ id: "roles", label: "역할 패널", icon: Tags, slides: ["rolePanel"] },
	{ id: "ai", label: "AI 대화", icon: Sparkles, slides: ["ai", "weather"] },
	{ id: "tts", label: "TTS", icon: Mic, slides: ["tts"] },
	{ id: "play", label: "놀이", icon: Dices, slides: ["dice", "checkin"] },
	{ id: "dashboard", label: "웹 대시보드", icon: LayoutDashboard, slides: [] },
];

const slideIndexOf = (id: SlideId) => slideConfigs.findIndex((config) => config.id === id);
const panelOf = (feature: HeroFeature): HeroPanel => (feature.slides.length > 0 ? "discord" : "dashboard");

type HeroStagePauseReason = "pointer" | "focus" | "manual";

const ROTATE_MS = 8500;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

// 뒤 카드는 오른쪽 위로 비켜 서고, 앞 카드는 그 위를 덮어요. 두 카드의 크기는 항상 같아요.
const FRONT = { x: 0, y: 0, scale: 1 };
const BACK_WIDE = { x: 20, y: -20, scale: 0.985 };
const BACK_NARROW = { x: 12, y: -12, scale: 0.99 };

export function HeroCompositeStage() {
	const [panel, setPanel] = useState<HeroPanel>("discord");
	const [slide, setSlide] = useState<number>(() => slideIndexOf(FEATURES[0]!.slides[0]!));
	const [pauseReasons, setPauseReasons] = useState<ReadonlySet<HeroStagePauseReason>>(() => new Set());
	const tabRefs = useRef(new Map<string, HTMLButtonElement>());
	// Each visit to a tab opens its next example. The music tab starts open, so its first is already used.
	const visitsRef = useRef(new Map<string, number>([[FEATURES[0]!.id, 1]]));
	const tabRowRef = useRef<HTMLDivElement>(null);
	const slideId = slideConfigs[slide]!.id;
	const featureIndex = FEATURES.findIndex((feature) => (panel === "dashboard" ? feature.slides.length === 0 : feature.slides.includes(slideId)));
	const activeFeature = FEATURES[featureIndex]!;
	useCenteredActive(tabRowRef, activeFeature.id);
	const shouldReduce = Boolean(useReducedMotion());
	const isWide = useMinWidth("sm");
	const { ref, inView } = useInView({ threshold: 0.2 });

	const rotationEnabled = pauseReasons.size === 0 && !shouldReduce;
	const demoRunning = inView && !shouldReduce;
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

	const showFeature = (feature: HeroFeature) => {
		setPanel(panelOf(feature));
		if (feature.slides.length === 0) return;
		const visit = visitsRef.current.get(feature.id) ?? 0;
		visitsRef.current.set(feature.id, visit + 1);
		setSlide(slideIndexOf(feature.slides[visit % feature.slides.length]!));
	};

	const selectFeature = (feature: HeroFeature) => {
		showFeature(feature);
		updatePauseReason("manual", true);
	};

	useEffect(() => {
		if (!rotationEnabled || !inView) return undefined;
		const timer = window.setTimeout(() => showFeature(FEATURES[(featureIndex + 1) % FEATURES.length]!), ROTATE_MS);
		return () => window.clearTimeout(timer);
	}, [rotationEnabled, inView, featureIndex]);

	const onTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const nextIndex =
			event.key === "ArrowRight"
				? (featureIndex + 1) % FEATURES.length
				: event.key === "ArrowLeft"
					? (featureIndex - 1 + FEATURES.length) % FEATURES.length
					: event.key === "Home"
						? 0
						: event.key === "End"
							? FEATURES.length - 1
							: null;
		if (nextIndex === null) return;
		event.preventDefault();
		const next = FEATURES[nextIndex]!;
		selectFeature(next);
		tabRefs.current.get(next.id)?.focus({ preventScroll: true });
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
			className="relative mx-auto w-full xl:max-w-4xl xl:[--hero-card-outset:min(10.75rem,calc((100vw-56rem)/2-1.5rem))] 2xl:max-w-5xl"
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
			<div className="home-stage-tabs relative z-20 mx-auto mb-3.5 w-fit max-w-full rounded-control p-1 lg:mb-4">
				<div
					ref={tabRowRef}
					role="tablist"
					aria-label="시루 기능 미리보기"
					onKeyDown={onTabKeyDown}
					className="flex gap-1 overflow-x-auto scrollbar-none max-md:pr-6 max-md:[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]"
				>
					{FEATURES.map((feature) => {
						const selected = feature.id === activeFeature.id;
						return (
							<button
								key={feature.id}
								ref={(node) => {
									if (node) tabRefs.current.set(feature.id, node);
									else tabRefs.current.delete(feature.id);
								}}
								type="button"
								role="tab"
								id={`hero-tab-${feature.id}`}
								data-active={selected || undefined}
								aria-selected={selected}
								aria-controls={`hero-panel-${panelOf(feature)}`}
								tabIndex={selected ? 0 : -1}
								onClick={() => selectFeature(feature)}
								className={cn(
									"relative inline-flex shrink-0 cursor-pointer items-center gap-2 overflow-hidden whitespace-nowrap rounded-control-inner px-3.5 py-2.5 text-sm font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:min-h-11",
									selected ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
								)}
							>
								<feature.icon size={16} aria-hidden />
								{feature.label}
								{selected && (
									<span
										aria-hidden
										className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary-control"
										style={rotationEnabled && inView ? { animation: `toast-progress ${ROTATE_MS}ms linear reverse forwards` } : undefined}
									/>
								)}
							</button>
						);
					})}
				</div>
			</div>
			<div className="relative h-[30rem] sm:h-[32rem]">
				<div aria-hidden className="home-stage-ambient pointer-events-none absolute -inset-x-12 -inset-y-8 -z-10" />
				{PANELS.map((item) => {
					const isFront = item === panel;
					return (
						<m.div
							key={item}
							role="tabpanel"
							id={`hero-panel-${item}`}
							aria-labelledby={`hero-tab-${isFront ? activeFeature.id : FEATURES.find((feature) => panelOf(feature) === item)!.id}`}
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
								"absolute bottom-0 left-0 right-3 top-3 origin-top-right overflow-hidden rounded-card transition-colors duration-slow sm:right-5 sm:top-5",
								"bg-surface-1",
								isFront ? "home-stage-panel" : "home-stage-panel-back",
							)}
						>
							<div className={cn("absolute inset-0 transition-opacity duration-slow", !isFront && "opacity-55")}>
								{item === "discord" ? (
									<DiscordCommandAnimation
										activeSlide={slide}
										active={demoRunning && isFront}
										className="h-full w-full max-w-none rounded-none shadow-none ring-0 [&>div.flex-1>div:nth-child(2)]:min-h-0 [&>div.flex-1>div:nth-child(2)]:flex-1 [&>div.flex-1>div:nth-child(2)]:max-h-none"
										playerSync={playerSync}
										onSelectSlide={setSlide}
										onUserInteract={() => updatePauseReason("manual", true)}
									/>
								) : (
									<HeroDashboardStage active={demoRunning && isFront} />
								)}
							</div>
						</m.div>
					);
				})}
				<HeroSideCards scene={panel === "dashboard" ? "dashboard" : slideId} />
			</div>
		</div>
	);
}
