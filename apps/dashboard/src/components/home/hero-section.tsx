"use client";

import { useInView } from "react-intersection-observer";
import Link from "next/link";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { HeroCompositeStage } from "@/components/home/hero-app-stages";
import { WordRotator } from "@/components/home/word-rotator";
import { buttonVariants } from "@/components/ui/button";
import { CTA_HOVER } from "@/components/ui/button-variants";
import { useInvitePopup } from "@/hooks/use-invite-popup";
import { cn } from "@/lib/utils";

const HERO_WORDS = ["음악부터 AI까지,", "TTS부터 알림까지,", "게임부터 인사까지,"] as const;

export function HeroSection() {
	const { openInvite } = useInvitePopup();
	const { ref, inView } = useInView({ threshold: 0.15 });

	return (
		<section id="hero-section" ref={ref} className="relative isolate overflow-hidden">
			<div className="mx-auto w-full max-w-7xl px-(--page-margin) pt-8 pb-16 sm:pt-10 sm:pb-20 lg:pt-10 lg:pb-24">
				<div className="flex flex-col items-center gap-8 text-center lg:min-h-[calc(100svh-37rem)] lg:justify-center">
					<div className="flex flex-col items-center gap-4">
						<h1 className="font-title break-keep text-[clamp(2.5rem,12vw,3rem)] font-bold leading-[1.18] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-[4.25rem]">
							<WordRotator words={HERO_WORDS} running={inView} />
							<br />
							서버에 필요한 건<br className="md:hidden" /> <span className="text-primary-text">시루봇</span> 하나로.
						</h1>
						<p className="max-w-xl break-keep text-base font-medium text-pretty text-muted-foreground sm:text-lg lg:text-xl">초대만 하면 돼요. 설정은 웹에서, 기능은 전부 무료로.</p>
					</div>
					<div className="grid w-full grid-cols-2 gap-3 sm:w-[26rem] lg:w-[29rem]">
						<button
							type="button"
							onClick={() => openInvite()}
							className={cn(
								buttonVariants({ variant: "cta", size: "xl" }),
								"h-12 w-full justify-center gap-2 px-3 text-sm font-bold pointer-coarse:min-h-11 sm:text-base lg:h-14 lg:text-lg",
							)}
						>
							<InviteCtaIcon />시루 초대하기
						</button>
						<Link
							href="/servers"
							className={cn(
								buttonVariants({ variant: "secondary", size: "xl" }),
								CTA_HOVER,
								"h-12 w-full justify-center gap-2 px-3 text-sm font-bold pointer-coarse:min-h-11 sm:text-base lg:h-14 lg:text-lg",
							)}
						>
							서버 대시보드<ArrowCtaIcon />
						</Link>
					</div>
				</div>

				<div className="mt-8">
					<HeroCompositeStage />
				</div>
			</div>
		</section>
	);
}
