"use client";

import { useId, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { ArrowCtaIcon } from "@/components/home/cta-icons";
import { HELP_LINK } from "@/components/home/help-link";
import { M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

interface FaqItem {
	question: string;
	answer: string;
}

const FAQ_ITEMS: readonly FaqItem[] = [
	{
		question: "정말 모든 기능이 무료인가요?",
		answer: "네. 오토믹스, 10밴드 EQ, 싱크 가사, AI 대화, 움직이는 환영 카드까지 프리미엄 플랜이나 기능 잠금 없이 전부 무료로 쓸 수 있어요.",
	},
	{
		question: "서버마다 봇 프로필이나 강조 색을 다르게 쓸 수 있나요?",
		answer: "네. 웹 대시보드에서 서버별로 시루의 별명, 프로필, 음악 카드와 버튼에 쓰이는 강조 색, 움직이는 환영 카드까지 각 서버 분위기에 맞게 따로 꾸밀 수 있어요.",
	},
	{
		question: "노래가 나오다 음악 서버가 멈추면 어떻게 되나요?",
		answer: "재생 중인 음악 서버에 문제가 생기면 시루가 다른 서버로 세션을 자동으로 옮겨서, 듣던 곡과 대기열을 끊김 없이 이어서 재생해요.",
	},
	{
		question: "웹 대시보드 없이 Discord 명령어만으로도 쓸 수 있나요?",
		answer: "물론이에요. /재생, /현재곡, /음악 필터, @시루처럼 Discord 채팅창에서 바로 쓸 수 있고, 더 세밀한 서버 설정이나 브라우저 플레이어가 필요할 때만 웹 대시보드를 열면 돼요.",
	},
	{
		question: "AI 대화 기능은 서버의 모든 메시지를 읽나요?",
		answer: "아니요. 시루를 멘션하거나 지정된 AI 채널에서 말을 걸었을 때만 응답해요. 서버별 응답 범위, 도구 실행, 대화 기억 여부는 웹 대시보드에서 직접 켜고 끌 수 있어요.",
	},
	{
		question: "오픈소스인가요? 직접 호스팅할 수도 있나요?",
		answer: "네. GitHub(mochiLabs/SiruBOT)에 전체 소스 코드가 공개되어 있어 라이선스 범위 안에서 자유롭게 확인하고 직접 운영할 수 있어요.",
	},
];

export function FaqSection() {
	const baseId = useId();
	const [openIndex, setOpenIndex] = useState<number | null>(null);
	const reduceMotion = Boolean(useReducedMotion());

	return (
		<section className="border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
				<div className="lg:col-span-4">
					<h2 className="font-title break-keep text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl">자주 묻는 질문</h2>
					<p className="mt-3 max-w-xs break-keep text-sm font-medium leading-relaxed text-muted-foreground sm:text-base">
						시루봇을 초대하기 전에 가장 많이 궁금해하시는 내용을 모았어요.
					</p>
					<a
						href={HELP_LINK.href}
						target="_blank"
						rel="noopener noreferrer"
						className="group/cta mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-control text-sm font-semibold text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
					>
						{HELP_LINK.label}
						<ArrowCtaIcon />
					</a>
				</div>

				<div className="divide-y divide-border-subtle border-y border-border-subtle lg:col-span-8">
					{FAQ_ITEMS.map((item, index) => {
						const isOpen = openIndex === index;
						const btnId = `${baseId}-btn-${index}`;
						const panelId = `${baseId}-panel-${index}`;

						return (
							<div key={item.question}>
								<h3 className="m-0">
									<button
										type="button"
										id={btnId}
										aria-expanded={isOpen}
										aria-controls={panelId}
										onClick={() => setOpenIndex((prev) => (prev === index ? null : index))}
										className="flex w-full min-h-14 cursor-pointer items-center justify-between gap-4 rounded-control-inner py-5 text-left text-base font-semibold text-foreground transition-colors duration-fast hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
									>
										<span className="break-keep">{item.question}</span>
										<ChevronDown
											size={18}
											aria-hidden
											className={cn(
												"shrink-0 text-muted-foreground transition-transform duration-spatial-fast ease-spatial-fast",
												isOpen && "rotate-180 text-primary-text",
											)}
										/>
									</button>
								</h3>
								<AnimatePresence initial={false}>
									{isOpen && (
										<m.div
											id={panelId}
											role="region"
											aria-labelledby={btnId}
											className="overflow-hidden"
											initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
											animate={reduceMotion ? { opacity: 1 } : { height: "auto", opacity: 1 }}
											exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
											transition={
												reduceMotion
													? { duration: 0.1 }
													: {
															height: M3_SPRING.expressive.defaultSpatial,
															opacity: M3_SPRING.expressive.defaultEffects,
														}
											}
										>
											<p className="pb-5 pr-8 break-keep text-sm font-medium leading-relaxed text-muted-foreground">
												{item.answer}
											</p>
										</m.div>
									)}
								</AnimatePresence>
							</div>
						);
					})}
				</div>
			</div>
		</section>
	);
}
