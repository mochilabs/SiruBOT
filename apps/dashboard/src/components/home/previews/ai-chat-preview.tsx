"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { Hash } from "lucide-react";

import { motionBase, motionFast } from "@/components/motion/durations";
import { StreamingTypeText } from "@/components/streaming-type-text";
import { TypingText } from "@/components/typing-text";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

const utilities = [
	{
		title: "음악 재생",
		prompt: "즛토마요 노래 틀어줘",
		status: "시루가 음악을 찾는 중..",
		reply: "즛토마요 노래를 대기열에 추가했어요. 지금 음성 채널에서 재생 중이에요.",
	},
	{
		title: "날씨 확인",
		prompt: "내일 아침 비 와?",
		status: "시루가 날씨를 확인하는 중..",
		reply: "내일 서울은 이슬비 소식이 있고, 강수확률이 92%로 매우 높아요!",
	},
	{
		title: "장기 기억",
		prompt: "난 햄버거가 좋아 기억해줘",
		status: "시루가 메모리를 업데이트 하는중",
		reply: "알겠어! 햄버거 좋아하는구나? 딱 기억해둘게!",
	},
	{
		title: "택배 조회",
		prompt: "CJ대한통운 내 택배 어디쯤 왔어?",
		status: "시루가 배송 현황을 조회하는 중..",
		reply: "지금 서울 마포 터미널을 출발해 배달 중이에요. 오늘 오후 도착 예정이에요!",
	},
	{
		title: "오늘의 운세",
		prompt: "오늘 내 운세 알려줘",
		status: "시루가 오늘의 운세를 보는 중..",
		reply: "오늘은 작은 시도에서 좋은 결과가 따르는 날이에요. 아끼던 곡을 들어보세요!",
	},
];


function ChatPreview() {
	const shouldReduce = useReducedMotion();
	const [activeTool, setActiveTool] = useState(0);
	const [phase, setPhase] = useState(0);
	const [runId, setRunId] = useState(0);
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const reducedPreview = mounted && shouldReduce;
	const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const tabListRef = useRef<HTMLDivElement>(null);

	const current = utilities[activeTool];

	const clearAdvanceTimer = () => {
		if (advanceTimerRef.current) {
			clearTimeout(advanceTimerRef.current);
			advanceTimerRef.current = null;
		}
	};

	useEffect(() => clearAdvanceTimer, []);

	useEffect(() => {
		if (reducedPreview) {
			setPhase(2);
			return undefined;
		}
		if (phase === 0) {
			const timer = setTimeout(() => setPhase(1), 2100);
			return () => clearTimeout(timer);
		}
		if (phase === 1) {
			const timer = setTimeout(() => setPhase(2), 1200);
			return () => clearTimeout(timer);
		}
		return undefined;
	}, [phase, activeTool, runId, reducedPreview]);

	const advanceTool = () => {
		if (reducedPreview) return;
		clearAdvanceTimer();
		advanceTimerRef.current = setTimeout(() => {
			setActiveTool((prev) => (prev + 1) % utilities.length);
			setPhase(0);
		}, 2400);
	};

	const selectTool = (index: number) => {
		clearAdvanceTimer();
		setActiveTool(index);
		setRunId((n) => n + 1);
		setPhase(reducedPreview ? 2 : 0);
	};

	const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const last = utilities.length - 1;
		const next =
			event.key === "ArrowRight"
				? (activeTool + 1) % utilities.length
				: event.key === "ArrowLeft"
					? (activeTool + last) % utilities.length
					: event.key === "Home"
						? 0
						: event.key === "End"
							? last
							: null;
		if (next === null) return;
		event.preventDefault();
		selectTool(next);
		(tabListRef.current?.children[next] as HTMLElement | undefined)?.focus();
	};

	return (
		<div className="flex flex-col gap-4 p-4">
			<div className="space-y-2">
				<div
					ref={tabListRef}
					className="flex flex-wrap items-center gap-1.5"
					role="tablist"
					aria-label="AI 도구 대화 예시"
					onKeyDown={handleTabKeyDown}
				>
					{utilities.map((item, idx) => {
						const active = idx === activeTool;
						return (
							<button
								key={item.title}
								id={`ai-chat-tab-${idx}`}
								type="button"
								role="tab"
								aria-selected={active}
								aria-controls="ai-chat-tabpanel"
								tabIndex={active ? 0 : -1}
								onClick={() => selectTool(idx)}
								className={cn(
									"min-h-8 cursor-pointer rounded-control-inner px-3 py-1 text-2xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
									active ? "bg-primary-control text-primary-control-text" : "bg-discord-bg text-discord-text hover:bg-discord-btn-active",
								)}
							>
								{item.title}
							</button>
						);
					})}
				</div>
			</div>

			<div
				id="ai-chat-tabpanel"
				role="tabpanel"
				aria-labelledby={`ai-chat-tab-${activeTool}`}
				className="min-h-[10.5rem]"
			>
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={`${current.title}-${runId}`}
						initial={reducedPreview ? false : { opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={reducedPreview ? undefined : { opacity: 0 }}
						transition={{ duration: motionBase, ease: "easeOut" }}
						className="space-y-3 pt-1"
					>
						<div className="flex gap-2.5">
							<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-2xs font-bold text-discord-text">사</div>
							<div className="min-w-0 flex-1">
								<div className="flex items-baseline gap-2">
									<span className="text-sm font-semibold text-discord-text">사용자</span>
									<span className="text-2xs text-discord-text-muted">오후 8:11</span>
								</div>
								<p className="mt-1 flex flex-wrap items-center text-sm text-discord-text">
									<span className="mr-1 shrink-0 rounded-sm bg-discord-primary/15 px-1 font-semibold text-discord-light">@시루</span>
									{!reducedPreview && phase === 0 ? (
										<TypingText key={`prompt-${current.title}-${runId}`} texts={[current.prompt]} speed={70} className="min-w-0" />
									) : (
										<span className="min-w-0">{current.prompt}</span>
									)}
								</p>
							</div>
						</div>

						{(reducedPreview || phase > 0) && (
							<m.div
								initial={reducedPreview ? false : { opacity: 0 }}
								animate={{ opacity: 1 }}
								transition={{ duration: motionBase, ease: "easeOut" }}
								className="flex gap-2.5"
							>
								<div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full">
									<Image src={SIRU_ASSETS.avatar} alt="시루" fill loading="eager" className="object-cover" sizes="32px" />
								</div>
								<div className="flex min-w-0 flex-1 flex-col gap-1">
									<div className="flex items-center gap-2">
										<span className="text-sm font-semibold text-discord-text">시루</span>
										<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
										<span className="text-2xs text-discord-text-muted">오후 8:12</span>
									</div>
									<AnimatePresence mode="wait" initial={false}>
										{!reducedPreview && phase === 1 ? (
											<m.p
												key="thinking"
												initial={{ opacity: 0 }}
												animate={{ opacity: 1 }}
												exit={{ opacity: 0 }}
												transition={{ duration: motionFast }}
												className="flex items-center gap-1.5 text-2xs font-medium text-discord-text-muted"
											>
												시루가 생각 중
												<span className="flex gap-0.5" aria-hidden>
													{[0, 1, 2].map((dot) => (
														<m.span
															key={dot}
															className="h-1 w-1 rounded-full bg-discord-text-muted"
															animate={{ opacity: [0.3, 1, 0.3] }}
															transition={{ duration: 1, repeat: Infinity, delay: dot * 0.2 }}
														/>
													))}
												</span>
											</m.p>
										) : (
											<m.div
												key="reply"
												initial={reducedPreview ? false : { opacity: 0 }}
												animate={{ opacity: 1 }}
												transition={{ duration: motionFast }}
											>
												<p className="mb-1 text-2xs font-medium text-discord-text-muted">
													{current.status}
												</p>
												<p className="text-sm leading-relaxed text-discord-text">
													{reducedPreview ? (
														current.reply
													) : (
														<StreamingTypeText key={`reply-${current.title}-${runId}`} text={current.reply} speed={40} onComplete={advanceTool} />
													)}
												</p>
											</m.div>
										)}
									</AnimatePresence>
								</div>
							</m.div>
						)}
					</m.div>
				</AnimatePresence>
			</div>
		</div>
	);
}

export function AiChatPreview() {
	return (
		<div className="flex min-w-0 flex-col overflow-hidden rounded-card bg-discord-embed ring-1 ring-border-subtle">
			<div className="flex items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
				<Hash size={14} className="text-discord-text-muted" aria-hidden />
				<span className="text-xs font-semibold text-discord-text">ai-라운지</span>
			</div>
			<ChatPreview />
		</div>
	);
}
