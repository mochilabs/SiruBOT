"use client";

import { useInView } from "react-intersection-observer";
import Link from "next/link";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { HeroCompositeStage } from "@/components/home/hero-app-stages";
import { WordRotator } from "@/components/home/word-rotator";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const HERO_WORDS = ["음악부터 AI까지", "TTS부터 알림까지", "서버 관리까지"] as const;

export function HeroSection() {
	const { ref, inView } = useInView({ threshold: 0.15 });

	return (
		<section id="hero-section" ref={ref} className="relative isolate overflow-hidden">
			<div className="mx-auto w-full max-w-6xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-20 lg:px-8 lg:pt-20 lg:pb-24">
				<div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
					<div className="max-w-2xl">
						<h1 className="break-keep text-4xl font-extrabold leading-[1.1] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-6xl">
							<WordRotator words={HERO_WORDS} running={inView} />
							<br />
							시루에게 맡겨요.
						</h1>
						<p className="mt-5 max-w-md break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
							채팅에 곡 제목을 입력하면 재생하고, 웹에서 서버 설정과 대기열을 이어서 관리해요.
						</p>
					</div>
					<div className="grid grid-cols-2 gap-3 lg:w-[27rem] lg:pb-2">
						<Link
							href="/invite"
							className={cn(
								buttonVariants({ variant: "cta", size: "xl" }),
								"h-12 w-full justify-center gap-2 px-3 text-sm font-bold pointer-coarse:min-h-11 sm:text-base",
							)}
						>
							<InviteCtaIcon />시루 초대하기
						</Link>
						<Link
							href="/servers"
							className={cn(
								buttonVariants({ variant: "secondary", size: "xl" }),
								"h-12 w-full justify-center gap-2 px-3 text-sm font-bold pointer-coarse:min-h-11 sm:text-base",
							)}
						>
							서버 대시보드<ArrowCtaIcon />
						</Link>
					</div>
				</div>

				<div className="mt-10 sm:mt-12">
					<HeroCompositeStage />
				</div>
			</div>
		</section>
	);
}
