"use client";

import { type ReactNode, useRef, useState } from "react";
import { AnimatePresence, m, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";
import { useMediaQuery } from "@/hooks/use-media-query";
import { smoothScrollTo } from "@/lib/smooth-scroll";
import { cn } from "@/lib/utils";

export interface ChapterFeature {
	title: string;
	description: string;
	// 스크롤 칸 수예요. 2 이상이면 preview가 칸 번호를 받아 그 안에서 화면을 바꿔요.
	steps?: number;
	preview: ReactNode | ((step?: number) => ReactNode);
}

interface ChapterProps {
	name: string;
	title: string;
	features: readonly ChapterFeature[];
	reverse?: boolean;
}

const render = (feature: ChapterFeature, step?: number) => (typeof feature.preview === "function" ? feature.preview(step) : feature.preview);

// 기능 하나가 화면에 머무는 스크롤 거리예요.
const STEP_SVH = 44;

function ChapterHeading({ title }: { title: string }) {
	return <h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground lg:text-[2.75rem]">{title}</h2>;
}

function PinnedChapter({ name, title, features, reverse }: ChapterProps) {
	const targetRef = useRef<HTMLElement>(null);
	const [slot, setSlot] = useState(0);
	const reducedMotion = useReducedMotion();
	const starts = features.map((_, index) => features.slice(0, index).reduce((sum, feature) => sum + (feature.steps ?? 1), 0));
	const totalSlots = features.reduce((sum, feature) => sum + (feature.steps ?? 1), 0);
	const active = starts.findLastIndex((start) => start <= slot);
	const { scrollYProgress } = useScroll({ target: targetRef, offset: ["start start", "end end"] });

	useMotionValueEvent(scrollYProgress, "change", (progress) => {
		setSlot(Math.min(totalSlots - 1, Math.max(0, Math.floor(progress * totalSlots))));
	});

	const jumpTo = (index: number) => {
		const target = targetRef.current;
		if (!target) return;
		const distance = target.offsetHeight - window.innerHeight;
		const top = target.getBoundingClientRect().top + window.scrollY;
		smoothScrollTo(top + ((starts[index] + 0.5) / totalSlots) * distance, { reducedMotion: Boolean(reducedMotion) });
	};

	return (
		<section ref={targetRef} className="relative border-t border-border-subtle" style={{ height: `calc(${totalSlots * STEP_SVH}svh + 100svh)` }}>
			<div className="sticky top-0 flex h-svh items-center">
				<div className="mx-auto grid w-full max-w-6xl grid-cols-12 items-center gap-8 px-6 lg:gap-14 lg:px-8">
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
											<span className="block break-keep text-base font-semibold sm:text-lg">{feature.title}</span>
											<AnimatePresence initial={false}>
												{isActive && (
													<m.span
														className="block overflow-hidden"
														initial={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
														animate={reducedMotion ? { opacity: 1 } : { height: "auto", opacity: 1 }}
														exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
														transition={
															reducedMotion
																? { duration: 0.15 }
																: {
																		height: M3_SPRING.expressive.defaultSpatial,
																		opacity: M3_SPRING.expressive.defaultEffects,
																	}
														}
													>
														<span className="block pt-2 break-keep text-sm font-medium leading-relaxed text-muted-foreground">{feature.description}</span>
													</m.span>
												)}
											</AnimatePresence>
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

function FlowChapter({ name, title, features }: Omit<ChapterProps, "reverse">) {
	return (
		<section aria-label={name} className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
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
export function FeatureChapter({ name, title, features, reverse }: ChapterProps) {
	const pinned = useMediaQuery("(min-width: 768px) and (min-height: 640px)");
	return pinned ? (
		<PinnedChapter name={name} title={title} features={features} reverse={reverse} />
	) : (
		<FlowChapter name={name} title={title} features={features} />
	);
}
