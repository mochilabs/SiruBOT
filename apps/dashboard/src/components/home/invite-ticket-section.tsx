"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import Link from "next/link";
import { m, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "framer-motion";

import { FADE, SPATIAL } from "@/components/home/bot-showcase/motion";
import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { FeatureDanmaku } from "@/components/home/feature-danmaku";
import { HELP_LINK } from "@/components/home/help-link";
import { PixelSpectrum } from "@/components/home/pixel-spectrum";
import { cn } from "@/lib/utils";

/** Once the pink card has nearly finished opening, its contents rise in from the top down. */
const OPEN_AT = 0.35;
const CONTENT_VARIANTS = { hidden: {}, shown: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } } } as const;
const ITEM_VARIANTS = {
	hidden: { opacity: 0, y: 18 },
	shown: { opacity: 1, y: 0, transition: { y: SPATIAL, opacity: FADE } },
} as const;

export function InviteTicketSection() {
	const sectionRef = useRef<HTMLElement>(null);
	const reduceMotion = Boolean(useReducedMotion());
	const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start end", "start start"] });
	const shrink = useTransform(scrollYProgress, [0.2, 1], [1, 0], { clamp: true });
	const { ref: viewRef, inView } = useInView({ threshold: 0.2 });
	const [opened, setOpened] = useState(false);
	useMotionValueEvent(shrink, "change", (value) => {
		if (value < OPEN_AT) setOpened(true);
	});
	// A reload restores the scroll position without a change event, so check where it already is.
	useEffect(() => {
		if (shrink.get() < OPEN_AT) setOpened(true);
	}, [shrink]);

	const link =
		"group/cta inline-flex h-14 items-center justify-center gap-2 rounded-control px-8 text-base font-bold transition-[opacity,scale,translate] duration-fast hover:-translate-y-0.5 hover:opacity-85 active:translate-y-0 active:scale-[0.97] motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

	return (
		<section
			ref={sectionRef}
			className="relative border-t border-border-subtle py-12 max-lg:h-auto sm:py-16 lg:h-[115svh] lg:py-0"
		>
			<div
				ref={viewRef}
				className="relative isolate text-primary-control-text lg:sticky lg:top-[var(--navbar-h)] lg:flex lg:h-[calc(100svh-var(--navbar-h))] lg:items-center"
			>
				<m.div
					aria-hidden
					className={cn(
						"absolute inset-0 -z-10 overflow-hidden bg-primary-control",
						reduceMotion
							? "inset-x-2 rounded-card lg:inset-3"
							: "[clip-path:inset(calc(var(--shrink,0)*4%)_calc(var(--shrink,0)*8%_+_0.5rem)_round_var(--r-card))] lg:[clip-path:inset(calc(var(--shrink,0)*14%_+_0.75rem)_calc(var(--shrink,0)*20%_+_0.75rem)_round_calc(var(--shrink,0)*0.5rem_+_var(--r-card)))]",
					)}
					style={reduceMotion ? undefined : ({ "--shrink": shrink } as unknown as CSSProperties)}
				>
					<PixelSpectrum
						playing={inView && !reduceMotion}
						className="absolute inset-x-0 bottom-0 h-36 w-full fill-primary-control-text opacity-20 sm:h-48 lg:bottom-3 lg:h-64"
					/>
				</m.div>
				<m.div
					variants={CONTENT_VARIANTS}
					initial={reduceMotion ? false : "hidden"}
					animate={reduceMotion || opened ? "shown" : "hidden"}
					className="mx-auto flex w-full max-w-6xl flex-col items-center px-8 py-16 text-center sm:px-12 sm:py-24 lg:px-6 lg:py-16"
				>
					<m.h2 variants={ITEM_VARIANTS} className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-5xl">
						오늘 밤 선곡은
						<br />
						시루한테 맡겨요
					</m.h2>
					<m.p variants={ITEM_VARIANTS} className="mt-5 break-keep text-base font-semibold">초대하고 첫 곡을 틀어 보세요. 나머지는 시루가 이어갈게요.</m.p>
					<m.div variants={ITEM_VARIANTS} className="mt-10 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
						<Link href="/invite" className={`${link} bg-background text-foreground`}>
							<InviteCtaIcon />
							내 서버에 시루 초대하기
						</Link>
						<Link href="/servers" className={`${link} underline-offset-4 hover:underline`}>
							웹 대시보드 열기
							<ArrowCtaIcon />
						</Link>
					</m.div>
					<m.div variants={ITEM_VARIANTS} className="mt-12 w-full sm:mt-14">
						<FeatureDanmaku reducedMotion={reduceMotion} />
					</m.div>
					<m.div variants={ITEM_VARIANTS} className="mt-10 flex flex-col items-center gap-3 border-t border-primary-control-text/20 pt-8 sm:mt-14 sm:flex-row sm:gap-4">
						<p className="break-keep text-sm font-semibold">아이디어가 있거나 쓰다가 막히셨나요?</p>
						<a
							href={HELP_LINK.href}
							target="_blank"
							rel="noopener noreferrer"
							className="group/cta inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold ring-1 ring-inset ring-primary-control-text/40 transition-colors duration-fast hover:bg-primary-control-text/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							{HELP_LINK.label}
							<ArrowCtaIcon size={16} />
						</a>
					</m.div>
				</m.div>
			</div>
		</section>
	);
}
