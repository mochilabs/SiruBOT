"use client";

import { useEffect, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import { Check, ChevronRight } from "lucide-react";

import { SiruIcon } from "@/components/home/siru-icon";

const FREE_POINTS = ["프리미엄 플랜 없음", "광고 없음", "기능 잠금 없음", "코드 전부 공개"] as const;

export function PromiseSection() {
	const prefersReducedMotion = useReducedMotion();
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const reducedMotion = mounted && prefersReducedMotion === true;

	return (
		<section className="border-t border-border-subtle py-16 sm:py-24">
			<div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
				<div className="relative overflow-hidden rounded-card bg-primary-control p-6 text-primary-control-text sm:p-10 lg:col-span-7">
					<p className="text-xs font-bold text-primary-control-text">요금</p>
					<h2 className="mt-3 break-keep text-3xl font-extrabold leading-[1.12] tracking-[-0.035em] text-primary-control-text sm:text-5xl">
						위 기능,
						<br />
						전부 무료예요.
					</h2>
					<p className="mt-4 max-w-md break-keep text-base font-medium leading-relaxed text-primary-control-text">
						오토믹스도, AI 대화도, 움직이는 환영 카드도 돈 내고 여는 기능이 아니에요.
					</p>
					<ul className="mt-8 grid grid-cols-2 gap-x-6 gap-y-3">
						{FREE_POINTS.map((point) => (
							<li key={point} className="flex items-center gap-2.5 text-sm font-semibold text-primary-control-text">
								<span className="flex shrink-0 items-center justify-center rounded-full bg-primary-control-text/15 p-1 text-primary-control-text">
									<Check size={14} strokeWidth={3} aria-hidden />
								</span>
								{point}
							</li>
						))}
					</ul>
				</div>

				<div className="flex flex-col justify-between rounded-card bg-surface-1 p-6 ring-1 ring-border-subtle sm:p-10 lg:col-span-5">
					<div>
						<SiruIcon name="headphone" size={28} />
						<h2 className="mt-5 break-keep text-2xl font-extrabold leading-[1.2] tracking-[-0.035em] text-foreground sm:text-3xl">
							음악 서버가 멈춰도
							<br />
							노래는 이어져요.
						</h2>
						<p className="mt-4 break-keep text-sm font-medium leading-relaxed text-muted-foreground">
							재생 중인 음악 서버에 문제가 생기면 시루가 다른 서버로 옮겨서, 듣던 곡과 대기열을 그대로 이어 틀어요.
						</p>
					</div>
					<div aria-hidden className="mt-8 flex items-center gap-2 text-xs font-bold text-muted-foreground">
						<span className="flex items-center gap-1.5 rounded-full bg-surface-3 px-2.5 py-1 line-through decoration-2">서버 A</span>
						<span className="relative flex h-3 flex-1 items-center">
							<span className="h-px w-full bg-border-strong" />
							<ChevronRight size={14} strokeWidth={2.5} className="absolute -right-1 text-border-strong" />
							{reducedMotion ? (
								<span className="absolute left-1/2 size-2 -translate-x-1/2 rounded-full bg-primary-control" />
							) : (
								<span className="pointer-events-none absolute inset-0 overflow-hidden">
									<m.span
										className="absolute inset-y-0 left-0 flex w-full items-center"
										initial={{ x: "0%", opacity: 0 }}
										animate={{ x: ["0%", "92%"], opacity: [0, 1, 1, 0] }}
										transition={{ duration: 1.4, repeat: Infinity, repeatDelay: 2.6, delay: 0.8, ease: "easeInOut" }}
									>
										<span className="size-2 shrink-0 rounded-full bg-primary-control" />
									</m.span>
								</span>
							)}
						</span>
						<span className="flex items-center gap-1.5 rounded-full bg-primary-control/15 px-2.5 py-1 text-primary-text">
							<span className="size-1.5 rounded-full bg-primary-control" />
							서버 B에서 재생 중
						</span>
					</div>
				</div>
			</div>
		</section>
	);
}
