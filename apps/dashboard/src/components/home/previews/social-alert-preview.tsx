"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { CirclePlay, Hash, Radio, Tv } from "lucide-react";

import { motionBase, motionFast } from "@/components/motion/durations";
import { M3_EASE } from "@/components/motion/tokens";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

interface AlertMock {
	id: "chzzk" | "youtube" | "twitch";
	platform: string;
	accentColor: string;
	webhookName: string;
	mention: string;
	message: string;
	author: string;
	title: string;
	category: string;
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
		category: "음악 · 소통 방송",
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
		category: "새 업로드 영상",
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
		category: "Just Chatting · 인디 게임",
		footer: "트위치 알림",
		timestamp: "방금 전",
		live: true,
		badgeText: "LIVE",
		icon: Radio,
	},
];

const CYCLE_MS = 4000;

export function SocialAlertPreview() {
	const shouldReduce = useReducedMotion();
	const { ref, inView } = useInView({ triggerOnce: false, threshold: 0.25 });
	const [activeIndex, setActiveIndex] = useState(0);
	const [manual, setManual] = useState(false);
	const tabListRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!inView || shouldReduce || manual) return undefined;
		const timer = setInterval(() => {
			setActiveIndex((prev) => (prev + 1) % ALERTS.length);
		}, CYCLE_MS);
		return () => clearInterval(timer);
	}, [inView, manual, shouldReduce]);

	const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const last = ALERTS.length - 1;
		const next =
			event.key === "ArrowRight"
				? (activeIndex + 1) % ALERTS.length
				: event.key === "ArrowLeft"
					? (activeIndex + last) % ALERTS.length
					: event.key === "Home"
						? 0
						: event.key === "End"
							? last
							: null;
		if (next === null) return;
		event.preventDefault();
		setManual(true);
		setActiveIndex(next);
		(tabListRef.current?.children[next] as HTMLElement | undefined)?.focus();
	};

	const alert = ALERTS[activeIndex];
	const Icon = alert.icon;

	return (
		<div ref={ref} className="flex h-full flex-col justify-between overflow-hidden rounded-card bg-discord-embed ring-1 ring-border-subtle">
			<div className="flex flex-wrap items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
				<span className="inline-flex items-center gap-1.5 text-xs font-semibold text-discord-text">
					<Hash size={14} className="text-discord-text-muted" aria-hidden />
					소식-알림
				</span>
				<div
					ref={tabListRef}
					onKeyDown={handleTabKeyDown}
					className="ml-auto flex items-center gap-1"
					role="tablist"
					aria-label="알림 플랫폼 예시"
				>
					{ALERTS.map((item, index) => (
						<button
							key={item.id}
							id={`social-alert-tab-${item.id}`}
							type="button"
							role="tab"
							aria-selected={activeIndex === index}
							aria-controls="social-alert-tabpanel"
							tabIndex={activeIndex === index ? 0 : -1}
							onClick={() => {
								setManual(true);
								setActiveIndex(index);
							}}
							className={cn(
								"min-h-8 cursor-pointer rounded-control-inner px-2.5 py-1 text-2xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11",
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

			<div id="social-alert-tabpanel" role="tabpanel" aria-labelledby={`social-alert-tab-${alert.id}`} className="min-h-[16.5rem] p-4">
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={alert.id}
						initial={shouldReduce ? { opacity: 1 } : { opacity: 0, y: 10 }}
						animate={{ opacity: 1, y: 0 }}
						exit={shouldReduce ? { opacity: 1 } : { opacity: 0, y: -6 }}
						transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
						className="flex items-start gap-2.5"
					>
						<span className="relative size-9 shrink-0 overflow-hidden rounded-full">
							<Image src={SIRU_ASSETS.avatar} alt="시루 알림" fill loading="eager" className="object-cover" sizes="36px" />
						</span>

						<div className="min-w-0 flex-1 space-y-1.5">
							<div className="flex flex-wrap items-center gap-1.5">
								<span className="text-sm font-bold text-discord-text">{alert.webhookName}</span>
								<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">
									앱
								</span>
								<span className="text-2xs text-discord-text-muted">{alert.timestamp}</span>
							</div>

							<p className="text-xs leading-relaxed text-discord-text">
								<span className="rounded-sm bg-discord-primary/15 px-1 py-0.5 font-semibold text-discord-light">
									{alert.mention}
								</span>{" "}
								{alert.message}
							</p>

							<m.div
								initial={shouldReduce ? { opacity: 1 } : { opacity: 0, scale: 0.99 }}
								animate={{ opacity: 1, scale: 1 }}
								transition={{ duration: motionFast, delay: shouldReduce ? 0 : 0.06, ease: M3_EASE.effectsFast }}
								className="relative overflow-hidden rounded-control bg-discord-bg p-3.5 pl-[1.125rem]"
							>
								<span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: alert.accentColor }} />
								<p className="text-2xs font-semibold text-discord-text-muted">{alert.author}</p>
								<p className="mt-0.5 truncate text-sm font-bold text-discord-light">{alert.title}</p>

								<div className="mt-3 flex items-center justify-between gap-3 rounded-control-inner bg-discord-embed px-3 py-3">
									<div className="flex min-w-0 items-center gap-2.5">
										<span className="flex size-9 shrink-0 items-center justify-center rounded-control-inner bg-discord-btn-active text-discord-text">
											<Icon size={18} aria-hidden />
										</span>
										<div className="min-w-0">
											<p className="truncate text-xs font-bold text-discord-text">{alert.platform}</p>
											<p className="truncate text-2xs text-discord-text-muted">{alert.category}</p>
										</div>
									</div>
									<span
										className={cn(
											"shrink-0 rounded-sm px-2 py-0.5 text-2xs font-bold tabular-nums",
											alert.live
												? "bg-destructive text-destructive-foreground"
												: "bg-discord-btn-active text-discord-text",
										)}
									>
										{alert.badgeText}
									</span>
								</div>

								<p className="mt-2.5 text-2xs text-discord-text-muted">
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
