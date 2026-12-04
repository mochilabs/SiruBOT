"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { useInView } from "react-intersection-observer";
import Link from "next/link";
import { m, useScroll, useTransform } from "framer-motion";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import { PixelSpectrum } from "@/components/home/pixel-spectrum";

// 서포트 서버 주소가 없는 환경에서는 GitHub 이슈로 안내해요.
const SUPPORT_SERVER = process.env.NEXT_PUBLIC_SUPPORT_SERVER;
const HELP_LINK = SUPPORT_SERVER
	? { href: SUPPORT_SERVER, label: "서포트 서버 가기" }
	: { href: "https://github.com/mochiLabs/SiruBOT/issues", label: "GitHub에 남기기" };

// 스크롤하면 가운데 카드가 화면 끝까지 넓어지고, 다 넓어지면 navbar와 탭바가 잠깐 숨어요.
export function InviteTicketSection() {
	const sectionRef = useRef<HTMLElement>(null);
	const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start end", "start start"] });
	const shrink = useTransform(scrollYProgress, [0.2, 1], [1, 0], { clamp: true });
	const { ref: spotlightRef, inView: spotlight } = useInView({ threshold: 0.7 });

	useEffect(() => {
		document.documentElement.toggleAttribute("data-spotlight", spotlight);
		return () => document.documentElement.removeAttribute("data-spotlight");
	}, [spotlight]);

	const link =
		"group/cta inline-flex h-14 items-center justify-center gap-2 rounded-control px-8 text-base font-extrabold transition-[opacity,scale] duration-fast hover:opacity-85 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

	return (
		// 꽉 찬 화면이 잠시 머물도록 섹션을 화면보다 길게 두고 안쪽을 고정해요.
		<section ref={sectionRef} className="relative h-[150svh] border-t border-border-subtle">
			<div
				ref={spotlightRef}
				className="sticky top-0 isolate flex h-svh items-center text-primary-control-text [--side:5%] sm:[--side:20%]"
			>
			{/* 다 넓어져도 가장자리에 여백을 남겨 화면 위에 뜬 카드처럼 보여요. */}
			<m.div
				aria-hidden
				className="absolute inset-0 -z-10 overflow-hidden bg-primary-control [clip-path:inset(calc(var(--shrink)*14%_+_0.75rem)_calc(var(--shrink)*var(--side)_+_0.75rem)_round_calc(var(--shrink)*0.5rem_+_1.75rem))]"
				style={{ "--shrink": shrink } as unknown as CSSProperties}
			>
				<PixelSpectrum playing={spotlight} className="absolute inset-x-0 bottom-3 h-48 w-full fill-primary-control-text opacity-20 sm:h-64" />
			</m.div>
			<div className="mx-auto flex w-full max-w-6xl flex-col items-center px-10 py-32 text-center sm:px-6">
				<h2 className="break-keep text-4xl font-black leading-[1.15] tracking-[-0.04em] sm:text-6xl">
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
					<div className="mt-14 flex flex-col items-center gap-3 border-t border-primary-control-text/20 pt-8 sm:flex-row sm:gap-4">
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
