"use client";

import { type CSSProperties, useRef } from "react";
import { useInView } from "react-intersection-observer";
import Link from "next/link";
import { m, useReducedMotion, useScroll, useTransform } from "framer-motion";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { PixelSpectrum } from "@/components/home/pixel-spectrum";
import { cn } from "@/lib/utils";

// 서포트 서버 주소가 없는 환경에서는 GitHub 이슈로 안내해요.
const SUPPORT_SERVER = process.env.NEXT_PUBLIC_SUPPORT_SERVER;
const HELP_LINK = SUPPORT_SERVER
	? { href: SUPPORT_SERVER, label: "서포트 서버 가기" }
	: { href: "https://github.com/mochiLabs/SiruBOT/issues", label: "GitHub에 남기기" };

export function InviteTicketSection() {
	const sectionRef = useRef<HTMLElement>(null);
	const reduceMotion = Boolean(useReducedMotion());
	const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start end", "start start"] });
	const shrink = useTransform(scrollYProgress, [0.2, 1], [1, 0], { clamp: true });
	const { ref: viewRef, inView } = useInView({ threshold: 0.2 });

	const link =
		"group/cta inline-flex h-14 items-center justify-center gap-2 rounded-control px-8 text-base font-extrabold transition-[opacity,scale] duration-fast hover:opacity-85 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

	return (
		<section
			ref={sectionRef}
			className="relative border-t border-border-subtle py-12 max-lg:h-auto sm:py-16 lg:h-[115svh] lg:py-0"
		>
			<div
				ref={viewRef}
				className="relative isolate mx-4 overflow-hidden rounded-card bg-primary-control text-primary-control-text sm:mx-6 lg:sticky lg:top-[var(--navbar-h)] lg:mx-0 lg:flex lg:h-[calc(100svh-var(--navbar-h))] lg:items-center lg:overflow-visible lg:rounded-none lg:bg-transparent"
			>
				<m.div
					aria-hidden
					className={cn(
						"absolute inset-0 -z-10 overflow-hidden bg-primary-control",
						reduceMotion
							? "lg:inset-3 lg:rounded-card"
							: "lg:[clip-path:inset(calc(var(--shrink,0)*14%_+_0.75rem)_calc(var(--shrink,0)*20%_+_0.75rem)_round_calc(var(--shrink,0)*0.5rem_+_var(--r-card)))]",
					)}
					style={reduceMotion ? undefined : ({ "--shrink": shrink } as unknown as CSSProperties)}
				>
					<PixelSpectrum
						playing={inView && !reduceMotion}
						className="absolute inset-x-0 bottom-0 h-36 w-full fill-primary-control-text opacity-20 sm:h-48 lg:bottom-3 lg:h-64"
					/>
				</m.div>
				<div className="mx-auto flex w-full max-w-6xl flex-col items-center px-6 py-16 text-center sm:px-10 sm:py-24 lg:px-6 lg:py-16">
					<h2 className="break-keep text-4xl font-extrabold leading-[1.15] tracking-[-0.035em] sm:text-5xl lg:text-6xl">
						오늘 밤 선곡은
						<br />
						시루한테 맡겨요.
					</h2>
					<p className="mt-5 break-keep text-base font-semibold">초대하면 바로 쓸 수 있어요. 무료 오픈소스예요.</p>
					<div className="mt-10 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
						<Link href="/invite" className={`${link} bg-background text-foreground`}>
							<InviteCtaIcon />
							내 서버에 시루 초대하기
						</Link>
						<Link href="/servers" className={`${link} underline-offset-4 hover:underline`}>
							웹 대시보드 열기
							<ArrowCtaIcon />
						</Link>
					</div>
					<div className="mt-12 flex flex-col items-center gap-3 border-t border-primary-control-text/20 pt-8 sm:mt-14 sm:flex-row sm:gap-4">
						<p className="break-keep text-sm font-semibold">아이디어가 있거나 쓰다가 막히셨나요?</p>
						<a
							href={HELP_LINK.href}
							target="_blank"
							rel="noopener noreferrer"
							className="group/cta inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-control-text/10 px-4 text-sm font-bold transition-colors duration-fast hover:bg-primary-control-text/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							{HELP_LINK.label}
							<ArrowCtaIcon size={16} />
						</a>
					</div>
				</div>
			</div>
		</section>
	);
}
