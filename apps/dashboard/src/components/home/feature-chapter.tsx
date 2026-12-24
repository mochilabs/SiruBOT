"use client";

import { type ReactNode, useRef } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";

import { useScrollSlots } from "@/components/home/use-scroll-slots";
import { Collapse } from "@/components/motion/primitives";
import { M3_SPRING } from "@/components/motion/tokens";
import { useMediaQuery } from "@/hooks/use-media-query";
import { minWidth } from "@/lib/breakpoints";
import { smoothScrollTo } from "@/lib/smooth-scroll";
import { cn } from "@/lib/utils";

export interface ChapterFeature {
	title: string;
	description: string;
	// 스크롤 칸 수예요. 2 이상이면 preview가 칸 번호를 받아 그 안에서 화면을 바꿔요.
	steps?: number;
	preview: ReactNode | ((step?: number) => ReactNode);
}

type ChapterSurface = "base" | "alt" | "ambient";

interface ChapterProps {
	name: string;
	title: string;
	features: readonly ChapterFeature[];
	reverse?: boolean;
	surface?: ChapterSurface;
}

const SURFACE_CLASS: Record<ChapterSurface, string> = {
	base: "",
	alt: "home-band-alt",
	ambient: "home-chapter-ambient",
};

const render = (feature: ChapterFeature, step?: number) => (typeof feature.preview === "function" ? feature.preview(step) : feature.preview);

// 기능 하나가 화면에 머무는 스크롤 거리예요.
const STEP_SVH = 44;

function ChapterHeading({ title }: { title: string }) {
	return <h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[3.5rem]">{title}</h2>;
}

function PinnedChapter({ name, title, features, reverse, surface = "base" }: ChapterProps) {
	const targetRef = useRef<HTMLElement>(null);
	const reducedMotion = useReducedMotion();
	const starts = features.map((_, index) => features.slice(0, index).reduce((sum, feature) => sum + (feature.steps ?? 1), 0));
	const totalSlots = features.reduce((sum, feature) => sum + (feature.steps ?? 1), 0);
	const slot = useScrollSlots(targetRef, totalSlots);
	const active = starts.findLastIndex((start) => start <= slot);

	const jumpTo = (index: number) => {
		const target = targetRef.current;
		if (!target) return;
		const distance = target.offsetHeight - window.innerHeight;
		const top = target.getBoundingClientRect().top + window.scrollY;
		smoothScrollTo(top + ((starts[index] + 0.5) / totalSlots) * distance, { reducedMotion: Boolean(reducedMotion) });
	};

	return (
		<section ref={targetRef} className={cn("relative border-t border-border-subtle", SURFACE_CLASS[surface])} style={{ height: `calc(${totalSlots * STEP_SVH}svh + 100svh)` }}>
			<div className="sticky top-0 flex h-svh items-center">
				<div className="mx-auto grid w-full max-w-7xl grid-cols-12 items-center gap-8 px-(--page-margin) lg:gap-16">
					<div className={cn("col-span-5", reverse && "order-2")}>
						<ChapterHeading title={title} />
						<ol className="mt-10 space-y-1 border-l border-border-subtle">
							{features.map((feature, index) => {
								const isActive = index === active;
								return (
									<li key={feature.title} className="relative">
										{isActive && (
											<m.span
												layoutId={`${name}-rail`}
												className="absolute inset-y-0 -left-px w-0.5 bg-primary-control"
												transition={reducedMotion ? { duration: 0.15 } : M3_SPRING.expressive.defaultSpatial}
											/>
										)}
										<button
											type="button"
											aria-current={isActive ? "step" : undefined}
											onClick={() => jumpTo(index)}
											className={cn(
												"block w-full cursor-pointer rounded-r-control py-2.5 pl-5 pr-3 text-left transition-colors duration-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
												isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
											)}
										>
											<span className="block break-keep text-base font-semibold sm:text-lg lg:text-[1.375rem] lg:leading-snug">{feature.title}</span>
											<Collapse open={isActive} as="span">
												<span className="block pt-2 break-keep text-sm font-medium lg:text-lg lg:leading-relaxed leading-relaxed text-muted-foreground">{feature.description}</span>
											</Collapse>
										</button>
									</li>
								);
							})}
						</ol>
					</div>
					<div className={cn("col-span-7 grid min-w-0", reverse && "order-1")}>
						<AnimatePresence initial={false}>
							<m.div
								key={active}
								className="col-start-1 row-start-1 min-w-0 self-center [@media(max-height:759px)]:[zoom:0.78] [@media(max-width:959px)]:[zoom:0.78]"
								initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 32, scale: 0.98 }}
								animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
								exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.98 }}
								transition={
									reducedMotion
										? { duration: 0.15 }
										: {
												default: M3_SPRING.expressive.defaultSpatial,
												opacity: M3_SPRING.expressive.defaultEffects,
											}
								}
							>
								{render(features[active], slot - starts[active])}
							</m.div>
						</AnimatePresence>
					</div>
				</div>
			</div>
		</section>
	);
}

function FlowChapter({ name, title, features, surface = "base" }: Omit<ChapterProps, "reverse">) {
	return (
		<section aria-label={name} className={cn("border-t border-border-subtle py-20 sm:py-28", SURFACE_CLASS[surface])}>
			<div className="mx-auto w-full max-w-7xl px-(--page-margin)">
				<ChapterHeading title={title} />
				<ol className="mt-10 space-y-16">
					{features.map((feature) => (
						<li key={feature.title} className="min-w-0">
							<h3 className="break-keep text-lg font-semibold text-foreground">{feature.title}</h3>
							<p className="mt-2 break-keep text-sm font-medium leading-relaxed text-muted-foreground">{feature.description}</p>
							<div className="mt-5 min-w-0">{render(feature)}</div>
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}

// 넓은 화면에서는 화면을 고정한 채 스크롤로 기능을 넘기고, 좁은 화면에서는 기능을 차례로 쌓아요.
export function FeatureChapter({ name, title, features, reverse, surface }: ChapterProps) {
	const pinned = useMediaQuery(`${minWidth("md")} and (min-height: 640px)`);
	return pinned ? (
		<PinnedChapter name={name} title={title} features={features} reverse={reverse} surface={surface} />
	) : (
		<FlowChapter name={name} title={title} features={features} surface={surface} />
	);
}
