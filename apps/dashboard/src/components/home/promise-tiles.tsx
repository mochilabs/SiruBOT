"use client";

import { m } from "framer-motion";
import { Check, ChevronRight, Gift, Headphones } from "lucide-react";

import { TILE_VARIANTS } from "@/components/home/bot-showcase/motion";
import { cn } from "@/lib/utils";

const FREE_POINTS = ["프리미엄 플랜 없음", "광고 없음", "기능 잠금 없음", "코드 전부 공개"] as const;

export function FreeTile({ className }: { className?: string }) {
	return (
		<m.li variants={TILE_VARIANTS} className={cn("relative min-w-0 rounded-card bg-surface-1 p-6 sm:p-8", className)}>
			<Gift strokeWidth={2} className="absolute right-6 top-6 size-7 text-primary-text sm:right-8 sm:top-8" aria-hidden />
			<h3 className="font-title break-keep pr-10 text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-4xl">
				위 기능,
				<br />
				전부 무료예요
			</h3>
			<p className="mt-4 max-w-md break-keep text-base font-medium leading-relaxed lg:text-lg text-muted-foreground">
				오토믹스도, AI 대화도, 움직이는 환영 카드도 돈 내고 여는 기능이 아니에요.
			</p>
			<ul className="mt-8 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
				{FREE_POINTS.map((point) => (
					<li key={point} className="flex items-center gap-3 text-sm font-medium text-foreground lg:text-base">
						<span className="flex shrink-0 items-center justify-center rounded-control-inner bg-primary-control/15 p-1 text-primary-text">
							<Check size={14} strokeWidth={3} aria-hidden />
						</span>
						{point}
					</li>
				))}
			</ul>
		</m.li>
	);
}

export function FailoverTile({ reducedMotion, className }: { reducedMotion: boolean; className?: string }) {
	return (
		<m.li variants={TILE_VARIANTS} className={cn("relative flex min-w-0 flex-col justify-between rounded-card bg-surface-1 p-6 sm:p-8", className)}>
			<Headphones strokeWidth={2} className="absolute right-6 top-6 size-7 text-primary-text sm:right-8 sm:top-8" aria-hidden />
			<div>
				<h3 className="font-title break-keep pr-10 text-2xl font-bold leading-[1.2] lg:text-3xl lg:leading-[1.2] tracking-[-0.02em] text-foreground">
					음악 서버가 멈춰도
					<br />
					노래는 이어져요
				</h3>
				<p className="mt-3 break-keep text-sm font-medium leading-relaxed text-muted-foreground lg:text-base">
					재생 중인 음악 서버에 문제가 생기면 시루가 다른 서버로 옮겨서, 듣던 곡과 대기열을 그대로 이어 틀어요.
				</p>
			</div>
			<div aria-hidden className="mt-8 flex items-center gap-2 text-xs font-bold text-muted-foreground">
				<span className="flex items-center gap-1.5 shrink-0 rounded-control-inner bg-surface-3 px-2.5 py-1 line-through decoration-2">서버 A</span>
				<span className="relative flex h-3 min-w-12 flex-1 items-center">
					<span className="h-px w-full bg-muted-foreground/40" />
					<ChevronRight size={14} strokeWidth={2.5} className="absolute -right-1 text-muted-foreground" />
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
				<span className="flex shrink-0 items-center gap-1.5 rounded-control-inner bg-primary-control/15 px-2.5 py-1 text-primary-text">
					<span className="size-1.5 rounded-full bg-primary-control" />
					서버 B<span className="max-sm:hidden">에서 재생 중</span>
				</span>
			</div>
		</m.li>
	);
}
