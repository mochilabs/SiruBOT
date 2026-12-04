"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import { AnimatePresence, m } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { SiruIcon } from "@/components/home/siru-icon";
import { motionBase, motionFast, motionSlow } from "@/components/motion/durations";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Value = boolean | string | number;

type Control =
	| { kind: "toggle"; id: string; name: string; from: boolean; to: boolean }
	| { kind: "choice"; id: string; name: string; options: string[]; from: string; to: string }
	| { kind: "slider"; id: string; name: string; min: number; max: number; step: number; unit: string; from: number; to: number };

interface SettingTab {
	id: string;
	label: string;
	controls: Control[];
}

const SETTING_TABS: SettingTab[] = [
	{
		id: "ai",
		label: "AI 채팅 설정",
		controls: [
			{ kind: "choice", id: "scope", name: "응답 범위", options: ["모든 채널", "#ai-라운지만"], from: "모든 채널", to: "#ai-라운지만" },
			{ kind: "toggle", id: "tools", name: "도구 사용", from: false, to: true },
			{ kind: "toggle", id: "memory", name: "대화 기억", from: false, to: true },
		],
	},
	{
		id: "music",
		label: "음악 설정",
		controls: [
			{ kind: "slider", id: "volume", name: "기본 볼륨", min: 0, max: 100, step: 5, unit: "%", from: 80, to: 100 },
			{ kind: "choice", id: "repeat", name: "반복 모드", options: ["반복 없음", "한 곡", "전체"], from: "반복 없음", to: "한 곡" },
			{ kind: "toggle", id: "related", name: "관련곡 추가", from: false, to: true },
		],
	},
	{
		id: "channel",
		label: "채널·권한 설정",
		controls: [
			{ kind: "choice", id: "musicChannel", name: "음악 채널", options: ["미지정", "#음악-라운지", "#봇-명령"], from: "미지정", to: "#음악-라운지" },
			{ kind: "choice", id: "djRole", name: "DJ 역할", options: ["없음", "DJ", "관리자"], from: "없음", to: "DJ" },
			{ kind: "choice", id: "search", name: "검색 동작", options: ["선택 재생", "즉시 재생"], from: "선택 재생", to: "즉시 재생" },
		],
	},
	{
		id: "temp",
		label: "임시 음성 채널",
		controls: [
			{ kind: "toggle", id: "enabled", name: "사용", from: false, to: true },
			{ kind: "choice", id: "place", name: "생성 위치", options: ["미지정", "게임 카테고리", "잡담 카테고리"], from: "미지정", to: "게임 카테고리" },
			{ kind: "slider", id: "limit", name: "인원 제한", min: 0, max: 10, step: 1, unit: "명", from: 0, to: 5 },
		],
	},
	{
		id: "filter",
		label: "오디오 필터",
		controls: [
			{ kind: "choice", id: "preset", name: "프리셋", options: ["표준", "베이스부스트", "나이트코어"], from: "표준", to: "베이스부스트" },
			{ kind: "toggle", id: "silenceSkip", name: "무음 스킵", from: false, to: true },
			{ kind: "slider", id: "crossfade", name: "크로스페이드", min: 0, max: 10, step: 1, unit: "초", from: 0, to: 4 },
		],
	},
];

const ROW_H = 56;
const ROW_GAP = 8;
const STEP_MS = 1500;

const controlKey = (tabId: string, controlId: string) => `${tabId}.${controlId}`;

function formatSlider(control: Extract<Control, { kind: "slider" }>, value: number) {
	if (value === 0) return control.id === "limit" ? "제한 없음" : "끄기";
	return `${value}${control.unit}`;
}

function AnimatedValue({ text }: { text: string }) {
	return (
		<span className="relative inline-flex overflow-hidden">
			<AnimatePresence mode="popLayout" initial={false}>
				<m.span
					key={text}
					className="whitespace-nowrap"
					initial={{ y: 12, opacity: 0 }}
					animate={{ y: 0, opacity: 1 }}
					exit={{ y: -12, opacity: 0 }}
					transition={{ duration: motionBase, ease: "easeOut" }}
				>
					{text}
				</m.span>
			</AnimatePresence>
		</span>
	);
}

function ControlRow({ control, value }: { control: Control; value: Value }) {
	return (
		<div className="flex min-w-0 items-center justify-between gap-3 rounded-control bg-surface-1 px-3" style={{ height: ROW_H }}>
			<span className="min-w-0 truncate text-sm font-medium text-foreground">{control.name}</span>
			{control.kind === "toggle" && (
				<span aria-hidden data-target className="pointer-events-none">
					<Switch size="sm" checked={value === true} tabIndex={-1} aria-label={control.name} />
				</span>
			)}
			{control.kind === "choice" && (
				<span data-target className="flex shrink-0 items-center gap-1 rounded-control bg-surface-2 px-2.5 py-1 text-xs font-semibold text-primary-text">
					<AnimatedValue text={String(value)} />
					<ChevronDown size={12} className="text-muted-foreground" aria-hidden />
				</span>
			)}
			{control.kind === "slider" && (
				<span className="flex min-w-0 shrink-0 items-center gap-2.5">
					<span data-target className="relative h-1.5 w-20 overflow-hidden rounded-full bg-surface-3 sm:w-24">
						<m.span
							className="absolute inset-y-0 left-0 rounded-full bg-primary-control"
							animate={{ width: `${((Number(value) - control.min) / (control.max - control.min)) * 100}%` }}
							transition={{ duration: 0.5, ease: "easeOut" }}
						/>
					</span>
					<span className="w-14 text-right text-xs font-semibold text-primary-text">
						<AnimatedValue text={formatSlider(control, Number(value))} />
					</span>
				</span>
			)}
		</div>
	);
}

export function DashboardPreview() {
	const [activeTab, setActiveTab] = useState(0);
	const [cursorRow, setCursorRow] = useState<number | null>(null);
	const [clickTick, setClickTick] = useState(0);
	const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });
	const [pressed, setPressed] = useState(false);
	const stageRef = useRef<HTMLDivElement>(null);
	const tabListRef = useRef<HTMLDivElement>(null);
	const [values, setValues] = useState<Record<string, Value>>(() => {
		const initial: Record<string, Value> = {};
		for (const tab of SETTING_TABS) for (const control of tab.controls) initial[controlKey(tab.id, control.id)] = control.from;
		return initial;
	});
	const { ref, inView } = useInView({ triggerOnce: true, threshold: 0.3 });
	const tab = SETTING_TABS[activeTab];

	useEffect(() => {
		if (!inView) return undefined;
		const current = SETTING_TABS[activeTab];
		const setAll = (pick: "from" | "to") =>
			setValues((prev) => {
				const next = { ...prev };
				for (const control of current.controls) next[controlKey(current.id, control.id)] = control[pick];
				return next;
			});
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			setAll("to");
			return undefined;
		}
		setAll("from");
		setCursorRow(null);
		const timers: Array<ReturnType<typeof setTimeout>> = [];
		current.controls.forEach((control, index) => {
			const start = 500 + index * STEP_MS;
			timers.push(
				setTimeout(() => {
					const stage = stageRef.current;
					const target = stage?.querySelectorAll<HTMLElement>("[data-target]")[index];
					if (stage && target) {
						const s = stage.getBoundingClientRect();
						const t = target.getBoundingClientRect();
						setCursorPos({ x: t.left - s.left + t.width / 2, y: t.top - s.top + t.height / 2 });
					}
					setCursorRow(index);
				}, start),
			);
			timers.push(setTimeout(() => setPressed(true), start + 600));
			timers.push(setTimeout(() => setPressed(false), start + 800));
			timers.push(
				setTimeout(() => {
					setClickTick((tick) => tick + 1);
					setValues((prev) => ({ ...prev, [controlKey(current.id, control.id)]: control.to }));
				}, start + 650),
			);
		});
		const end = 500 + current.controls.length * STEP_MS + 1200;
		timers.push(setTimeout(() => setCursorRow(null), end - 600));
		timers.push(setTimeout(() => setActiveTab((prev) => (prev + 1) % SETTING_TABS.length), end));
		return () => {
			for (const timer of timers) clearTimeout(timer);
		};
	}, [activeTab, inView]);

	const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const last = SETTING_TABS.length - 1;
		const next =
			event.key === "ArrowDown" || event.key === "ArrowRight"
				? (activeTab + 1) % SETTING_TABS.length
				: event.key === "ArrowUp" || event.key === "ArrowLeft"
					? (activeTab + last) % SETTING_TABS.length
					: event.key === "Home"
						? 0
						: event.key === "End"
							? last
							: null;
		if (next === null) return;
		event.preventDefault();
		setActiveTab(next);
		(tabListRef.current?.children[next] as HTMLElement | undefined)?.focus();
	};

	return (
		<div ref={ref} className="relative overflow-hidden rounded-card bg-card shadow-sm ring-1 ring-border-subtle">
			<div className="flex items-center gap-2 border-b border-border-subtle px-4 py-2.5">
				<SiruIcon name="dashboard" size={14} />
				<span className="text-xs font-semibold text-foreground">서버 설정</span>
				<span className="ml-auto text-2xs text-muted-foreground">웹 대시보드</span>
			</div>
			<div className="flex flex-col gap-3 p-3 sm:flex-row sm:p-4">
				<div
					ref={tabListRef}
					onKeyDown={handleTabKeyDown}
					className="flex min-w-0 shrink-0 flex-wrap gap-1.5 sm:flex-col"
					role="tablist"
					aria-label="설정 예시"
				>
					{SETTING_TABS.map((candidate, index) => (
						<button
							key={candidate.id}
							id={`dash-preview-tab-${candidate.id}`}
							type="button"
							role="tab"
							aria-selected={activeTab === index}
							aria-controls="dash-preview-panel"
							tabIndex={activeTab === index ? 0 : -1}
							onClick={() => setActiveTab(index)}
							className={cn(
								"flex min-h-9 shrink-0 cursor-pointer items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
								activeTab === index ? "bg-primary/15 text-primary-text" : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
							)}
						>
							<span
								className={cn("rounded-full transition-[width,height,background-color] duration-base", activeTab === index ? "h-2 w-2 bg-primary-control" : "h-1.5 w-1.5 bg-border")}
							/>
							{candidate.label}
						</button>
					))}
				</div>

				<div
					id="dash-preview-panel"
					role="tabpanel"
					aria-labelledby={`dash-preview-tab-${tab.id}`}
					className="relative min-w-0 flex-1 overflow-hidden rounded-control bg-surface-2 p-3"
				>
					<p className="mb-2 flex h-5 items-center text-2xs font-semibold text-foreground">{tab.label}</p>

					<div ref={stageRef} className="relative" style={{ minHeight: ROW_H * 3 + ROW_GAP * 2 }}>
						<AnimatePresence mode="popLayout" initial={false}>
							<m.div
								key={tab.id}
								className="space-y-2"
								initial={{ opacity: 0, y: 12 }}
								animate={{ opacity: 1, y: 0 }}
								exit={{ opacity: 0, y: -12 }}
								transition={{ duration: motionBase, ease: "easeOut" }}
							>
								{tab.controls.map((control) => (
									<ControlRow key={control.id} control={control} value={values[controlKey(tab.id, control.id)]} />
								))}
							</m.div>
						</AnimatePresence>

						<m.div
							aria-hidden
							className="pointer-events-none absolute top-0 left-0 z-10"
							initial={false}
							animate={{ x: cursorPos.x, y: cursorPos.y, opacity: cursorRow === null ? 0 : 1 }}
							transition={{ x: { duration: 0.6, ease: "easeInOut" }, y: { duration: 0.6, ease: "easeInOut" }, opacity: { duration: motionFast } }}
						>
							<m.span
								key={clickTick}
								className="absolute -top-4 -left-4 h-8 w-8 rounded-full border-2 border-primary-control"
								initial={{ scale: 0.4, opacity: clickTick === 0 ? 0 : 1 }}
								animate={{ scale: 1.7, opacity: 0 }}
								transition={{ duration: motionSlow, ease: "easeOut" }}
							/>
							<m.span
								className="absolute -top-3.5 -left-3.5 h-7 w-7 rounded-full border-2 border-foreground/85 bg-foreground/15 shadow-md"
								animate={{ scale: pressed ? 0.78 : 1 }}
								transition={{ duration: motionFast, ease: "easeOut" }}
							/>
						</m.div>
					</div>
				</div>
			</div>
		</div>
	);
}
