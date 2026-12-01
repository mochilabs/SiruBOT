"use client";

import { useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { CirclePlay, Radio, Tv } from "lucide-react";

import { motionBase, motionFast } from "@/components/motion/durations";
import { cn } from "@/lib/utils";

interface AlertMock {
	id: "youtube" | "chzzk" | "twitch";
	platform: string;
	accentColor: string;
	webhookName: string;
	mention: string;
	message: string;
	author: string;
	title: string;
	footer: string;
	timestamp: string;
	live: boolean;
	badgeText: string;
	icon: typeof CirclePlay;
}

const ALERTS: readonly AlertMock[] = [
	{
		id: "chzzk",
		platform: "Chzzk",
		accentColor: "#00ffa3",
		webhookName: "시루 알림",
		mention: "@방송알림",
		message: "치지직 생방송이 시작됐어요!",
		author: "시루 라이브",
		title: "저녁 수다 & 시청자 신청곡 듣기",
		footer: "치지직 알림",
		timestamp: "방금 전",
		live: true,
		badgeText: "LIVE",
		icon: Tv,
	},
	{
		id: "youtube",
		platform: "YouTube",
		accentColor: "#ff0000",
		webhookName: "시루 알림",
		mention: "@새영상",
		message: "새 영상이 올라왔어요!",
		author: "시루 공식 채널",
		title: "봄 산책 브이로그 #12 | 카페 투어와 플레이리스트",
		footer: "유튜브 알림",
		timestamp: "오늘 오후 8:00",
		live: false,
		badgeText: "12:48",
		icon: CirclePlay,
	},
	{
		id: "twitch",
		platform: "Twitch",
		accentColor: "#9146ff",
		webhookName: "시루 알림",
		mention: "@방송알림",
		message: "트위치 방송이 켜졌어요!",
		author: "sirulive",
		title: "오늘은 느긋하게 퍼즐 게임 100% 도전",
		footer: "트위치 알림",
		timestamp: "방금 전",
		live: true,
		badgeText: "LIVE",
		icon: Radio,
	},
];

const CYCLE_MS = 3800;

export function SocialAlertPreview() {
	const shouldReduce = useReducedMotion();
	const { ref, inView } = useInView({ triggerOnce: false, threshold: 0.25 });
	const [activeIndex, setActiveIndex] = useState(0);

	useEffect(() => {
		if (!inView || shouldReduce) return undefined;
		const timer = setInterval(() => {
			setActiveIndex((prev) => (prev + 1) % ALERTS.length);
		}, CYCLE_MS);
		return () => clearInterval(timer);
	}, [inView, shouldReduce]);

	const alert = ALERTS[activeIndex];
	const Icon = alert.icon;

	return (
		<div ref={ref} className="overflow-hidden rounded-card border border-border-subtle bg-discord-embed">
			<div className="flex items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
				<span className="text-xs font-semibold text-discord-text"># 소식-알림</span>
				<div className="ml-auto flex items-center gap-1" role="tablist" aria-label="알림 플랫폼 예시">
					{ALERTS.map((item, index) => (
						<button
							key={item.id}
							type="button"
							role="tab"
							aria-selected={activeIndex === index}
							onClick={() => setActiveIndex(index)}
							className={cn(
								"cursor-pointer rounded-control px-2 py-0.5 text-2xs font-bold transition-colors duration-fast",
								activeIndex === index
									? "bg-discord-btn-active text-discord-text"
									: "text-discord-text-muted hover:text-discord-text",
							)}
						>
							{item.platform}
						</button>
					))}
				</div>
			</div>

			<div className="min-h-[16.5rem] p-4">
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={alert.id}
						initial={shouldReduce ? { opacity: 1 } : { opacity: 0, y: 12 }}
						animate={{ opacity: 1, y: 0 }}
						exit={shouldReduce ? { opacity: 1 } : { opacity: 0, y: -8 }}
						transition={{ duration: motionBase, ease: "easeOut" }}
						className="flex items-start gap-2.5"
					>
						<span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-control/20 text-primary-text">
							<Icon size={16} aria-hidden />
						</span>

						<div className="min-w-0 flex-1 space-y-1.5">
							<div className="flex flex-wrap items-center gap-1.5">
								<span className="text-sm font-bold text-discord-text">{alert.webhookName}</span>
								<span className="rounded-sm bg-discord-blurple px-1.5 py-0.5 text-3xs font-bold uppercase tracking-wide text-white">
									앱
								</span>
								<span className="text-2xs text-discord-text-muted">{alert.timestamp}</span>
							</div>

							<p className="text-xs text-discord-text">
								<span className="rounded-sm bg-discord-blurple/25 px-1 py-0.5 font-semibold text-discord-link">
									{alert.mention}
								</span>{" "}
								{alert.message}
							</p>

							<m.div
								initial={shouldReduce ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
								animate={{ opacity: 1, scale: 1 }}
								transition={{ duration: motionFast, delay: shouldReduce ? 0 : 0.08, ease: "easeOut" }}
								className="overflow-hidden rounded-control border-l-4 bg-discord-btn/70 p-3"
								style={{ borderLeftColor: alert.accentColor }}
							>
								<p className="text-2xs font-semibold text-discord-text-muted">{alert.author}</p>
								<p className="mt-0.5 truncate text-sm font-bold text-discord-link">{alert.title}</p>

								<div className="relative mt-2.5 flex aspect-video max-h-28 w-full items-center justify-center overflow-hidden rounded-control-inner bg-discord-bg/80">
									<Icon size={28} className="text-discord-text-muted/60" aria-hidden />
									<span
										className={cn(
											"absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-3xs font-bold",
											alert.live
												? "bg-destructive text-white"
												: "bg-black/75 text-white tabular-nums",
										)}
									>
										{alert.live && <span aria-hidden className="size-1.5 rounded-full bg-white" />}
										{alert.badgeText}
									</span>
								</div>

								<p className="mt-2 text-2xs text-discord-text-muted">
									{alert.footer} · {alert.timestamp}
								</p>
							</m.div>
						</div>
					</m.div>
				</AnimatePresence>
			</div>
		</div>
	);
}
