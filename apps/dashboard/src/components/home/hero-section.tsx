"use client";

import { useInView } from "react-intersection-observer";
import Link from "next/link";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { HeroCompositeStage } from "@/components/home/hero-app-stages";
import { WordRotator } from "@/components/home/word-rotator";
import { Button, buttonVariants } from "@/components/ui/button";
import { CTA_HOVER } from "@/components/ui/button-variants";
import { useInvitePopup } from "@/hooks/use-invite-popup";
import { cn } from "@/lib/utils";

const HERO_WORDS = ["음악부터 AI까지,", "TTS부터 알림까지,", "게임부터 인사까지,"] as const;

export function HeroSection() {
	const { openInvite } = useInvitePopup();
	const { ref, inView } = useInView({ threshold: 0.15 });

	return (
		<section id="hero-section" ref={ref} className="home-hero relative isolate overflow-hidden pt-(--navbar-h)">
			<div aria-hidden className="home-hero-grid pointer-events-none absolute inset-0 -z-10" />
			<div className="mx-auto w-full max-w-7xl px-(--page-margin) pt-6 pb-10 sm:pt-8 sm:pb-12 lg:pt-[clamp(1.5rem,4svh,2.75rem)] lg:pb-16">
				<div className="flex flex-col items-center gap-6 text-center lg:gap-7">
					<div className="flex flex-col items-center gap-3.5">
						<h1 className="font-title break-keep text-[clamp(2.5rem,12vw,3rem)] font-bold leading-[1.18] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-[4.25rem]">
							<WordRotator words={HERO_WORDS} running={inView} />
							<br />
							서버에 필요한 건<br className="md:hidden" /> <span className="text-primary-text">시루봇</span> 하나로.
						</h1>
						<p className="max-w-2xl lg:max-w-3xl break-keep text-base font-medium text-balance text-muted-foreground sm:text-lg lg:text-xl lg:leading-relaxed">
							새 멤버를 반기고, 같이 듣고 놀 거리를 챙기고, 번거로운 관리까지 시루가 맡아요.<br className="hidden lg:block" /> 여러분은 커뮤니티를 즐기기만 하세요.
						</p>
					</div>
					<div className="grid w-full grid-cols-2 gap-3 sm:w-[26rem] lg:w-[29rem]">
						<Button
							variant="cta"
							size="xl"
							onClick={() => openInvite()}
							className="h-12 w-full justify-center gap-2 px-3 text-sm font-bold pointer-coarse:min-h-11 sm:text-base lg:h-14 lg:text-lg"
						>
							<InviteCtaIcon />시루 초대하기
						</Button>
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

				<div className="mt-6 sm:mt-7">
					<HeroCompositeStage />
				</div>
			</div>
		</section>
	);
}
