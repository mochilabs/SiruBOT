"use client";

import { useState } from "react";
import { useInView } from "react-intersection-observer";
import Link from "next/link";
import { Pause, Play } from "lucide-react";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { DiscordCommandAnimation } from "@/components/home/discord-command-animation";
import { PixelSpectrum } from "@/components/home/pixel-spectrum";
import { WordRotator } from "@/components/home/word-rotator";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const HERO_WORDS = ["음악부터 AI까지,", "TTS부터 알림까지,", "게임부터 인사까지,"] as const;

// slideConfigs의 인덱스: 재생, 추천, 대기열, TTS, AI, 날씨, 출석, 주사위
const DEMO_SLIDES = [1, 2, 3, 8, 4, 6, 9, 7] as const;
const DEMO_LABELS: Record<(typeof DEMO_SLIDES)[number], string> = {
	1: "재생",
	2: "추천",
	3: "대기열",
	8: "TTS",
	4: "AI",
	6: "날씨",
	9: "출석",
	7: "주사위",
};

export function HeroSection() {
	const [slide, setSlide] = useState<number>(DEMO_SLIDES[0]);
	const [paused, setPaused] = useState(false);
	const { ref, inView } = useInView({ threshold: 0.2 });

	const showNext = () =>
		setSlide((current) => {
			const position = DEMO_SLIDES.findIndex((index) => index === current);
			return DEMO_SLIDES[(position + 1) % DEMO_SLIDES.length];
		});

	return (
		<section id="hero-section" className="relative isolate overflow-hidden">
			<PixelSpectrum playing={inView && !paused} className="absolute inset-x-0 bottom-0 -z-10 h-44 w-full sm:h-64" />
			<div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:min-h-[calc(100svh-var(--navbar-h))] lg:grid-cols-12 lg:gap-14 lg:px-8 lg:pt-6 lg:pb-[calc(1.5rem+var(--navbar-h))]">
				<div className="min-w-0 lg:col-span-5">
					<h1 className="break-keep text-4xl font-black leading-[1.14] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-[3.25rem]">
						<WordRotator words={HERO_WORDS} running={inView} />
						<br />
						서버에 필요한 건
						<br />
						<span className="text-primary-text">시루봇</span> 하나로.
					</h1>
					<p className="mt-6 max-w-md break-keep text-lg font-medium leading-[1.65] tracking-[-0.01em] text-pretty text-muted-foreground">
						Discord에선 명령어 한 줄로, 웹에선 클릭 몇 번으로.
						<br className="max-sm:hidden" /> 재생도 설정도 편한 쪽에서 하면 돼요.
					</p>
					<div className="mt-8 flex flex-col gap-3 sm:flex-row">
						<Link href="/invite" className={cn(buttonVariants({ variant: "cta", size: "xl" }), "group/cta h-12 gap-2 px-7 text-base font-bold active:scale-[0.97]")}>
							<InviteCtaIcon />
							내 서버에 시루 초대하기
						</Link>
						<Link href="/servers" className={cn(buttonVariants({ variant: "ghost", size: "xl" }), "group/cta h-12 gap-2 px-5 text-base font-bold active:scale-[0.97]")}>
							웹 대시보드 열기
							<ArrowCtaIcon />
						</Link>
					</div>
				</div>

				<div ref={ref} className="min-w-0 lg:col-span-7">
					<DiscordCommandAnimation
						activeSlide={slide}
						active={inView && !paused}
						hideSidebar
						onSelectSlide={setSlide}
						onUserInteract={() => setPaused(true)}
						onDone={showNext}
					/>
					<div className="mt-3 flex items-center gap-1 rounded-control bg-background p-1" role="group" aria-label="명령어 예시">
						<div className="flex min-w-0 flex-1 gap-1 overflow-x-auto p-0.5 scrollbar-none">
						{DEMO_SLIDES.map((index) => (
							<Button
								key={index}
								variant="state-toggle"
								size="sm"
								active={slide === index}
								aria-pressed={slide === index}
								onClick={() => setSlide(index)}
								className="shrink-0 px-2.5 pointer-coarse:min-h-11"
							>
								{DEMO_LABELS[index]}
							</Button>
						))}
						</div>
						<Button
							variant="icon"
							size="icon-sm"
							aria-label={paused ? "데모 재생" : "데모 일시정지"}
							onClick={() => setPaused((value) => !value)}
							className="shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
						>
							{paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
						</Button>
					</div>
				</div>
			</div>
		</section>
	);
}
