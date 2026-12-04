"use client";

import { useState } from "react";
import Image from "next/image";
import { BarChart3, Bot, LayoutDashboard, ListMusic, Music, Radio, Repeat2, SlidersHorizontal, Sparkles, Volume2 } from "lucide-react";

import type { DemoPlayback } from "@/components/home/hero-demo-playback";
import { PlayPauseIcon, SkipDirectionIcon } from "@/components/motion/player-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { fmtTime } from "./previews/tracks";

const NAV = [
	{ icon: LayoutDashboard, label: "개요" },
	{ icon: Music, label: "음악", active: true },
	{ icon: Radio, label: "라이브" },
	{ icon: BarChart3, label: "통계" },
	{ icon: Bot, label: "AI 채팅" },
	{ icon: ListMusic, label: "커뮤니티" },
] as const;

const EQ_BARS = [0.55, 0.9, 0.7, 1, 0.62, 0.84, 0.48];
const FILTER_PRESETS = ["베이스 부스트", "나이트코어"] as const;

function DemoSwitch({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			onClick={() => onChange(!checked)}
			className={cn(
				"relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				checked ? "bg-primary-control" : "bg-surface-3",
			)}
		>
			<span
				aria-hidden
				className={cn(
					"size-3.5 rounded-full bg-background shadow-sm transition-transform duration-fast",
					checked ? "translate-x-[18px]" : "translate-x-[3px]",
				)}
			/>
		</button>
	);
}

export function HeroDashboardStage({ playback, reduceMotion }: { playback: DemoPlayback; reduceMotion: boolean }) {
	const [automix, setAutomix] = useState(true);
	const [crossfade, setCrossfade] = useState(false);
	const { track, trackIndex, duration, seconds, playing, progress, selectTrack, togglePlay } = playback;
	const live = playing && !reduceMotion;

	return (
		<div className="flex h-full min-h-0">
			<aside className="hidden w-40 shrink-0 flex-col border-r border-border-subtle bg-surface-2/35 p-3 md:flex">
				<div className="flex items-center gap-2 px-1">
					<span className="flex size-7 shrink-0 items-center justify-center rounded-control bg-primary-control text-2xs font-black text-primary-control-text">데</span>
					<span className="min-w-0 flex-1">
						<span className="block truncate text-xs font-extrabold text-foreground">데모 서버</span>
						<span className="block text-3xs text-muted-foreground">시루와 함께</span>
					</span>
				</div>
				<nav aria-label="서버 설정 메뉴" className="mt-3 space-y-0.5">
					{NAV.map((item) => (
						<span
							key={item.label}
							className={cn(
								"flex items-center gap-2 rounded-control-inner px-2 py-1.5 text-xs font-semibold",
								"active" in item && item.active ? "bg-surface-1 text-foreground shadow-sm ring-1 ring-border-subtle" : "text-muted-foreground",
							)}
						>
							<item.icon size={13} aria-hidden />
							<span className="truncate">{item.label}</span>
						</span>
					))}
				</nav>
				<div className="mt-auto flex items-center gap-1.5 border-t border-border-subtle px-1 pt-2.5 text-2xs font-semibold text-muted-foreground">
					<span className="size-1.5 rounded-full bg-success" aria-hidden />
					시루 봇 온라인
				</div>
			</aside>

			<section className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
				<div className="flex items-center justify-between gap-3">
					<div className="min-w-0">
						<p className="text-2xs font-bold text-muted-foreground">데모 서버 / 음악</p>
						<h2 className="text-base font-extrabold tracking-tight text-foreground">음악 설정</h2>
					</div>
					<span className="shrink-0 rounded-full bg-success/10 px-2 py-1 text-2xs font-bold text-success">자동 저장됨</span>
				</div>

				<div className="mt-4 flex items-center gap-3 border-y border-border-subtle py-3">
					<div className="relative size-11 shrink-0 overflow-hidden rounded-control bg-surface-2">
						<Image src={track.thumbnail} alt="" fill sizes="44px" className="object-cover" />
					</div>
					<div className="min-w-0 flex-1">
						<p className="truncate text-xs font-bold text-foreground">{track.title}</p>
						<p className="truncate text-2xs text-muted-foreground">
							{track.artist} · {fmtTime(seconds)} / {fmtTime(duration)}
						</p>
						<div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-3">
							<div className="h-full origin-left rounded-full bg-primary-control" style={{ transform: `scaleX(${progress / 100})` }} />
						</div>
					</div>
					<span className="flex h-6 items-end gap-[2px] max-sm:hidden" aria-hidden>
						{EQ_BARS.map((height, index) => (
							<span
								key={index}
								className="w-[3px] rounded-full bg-primary-control/70"
								style={{
									height: `${Math.round(height * 100)}%`,
									transformOrigin: "bottom",
									animation: live ? `hero-eq 1.2s ease-in-out ${index * 0.12}s infinite alternate` : undefined,
									opacity: playing ? 0.9 : 0.35,
								}}
							/>
						))}
					</span>
					<div className="flex shrink-0 items-center">
						<Button variant="ghost" size="icon-sm" aria-label="이전 곡" onClick={() => selectTrack(trackIndex - 1)} className="pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-muted-foreground">
							<SkipDirectionIcon direction="prev" size={13} />
						</Button>
						<Button variant="ghost" size="icon-sm" aria-label={playing ? "일시정지" : "재생"} aria-pressed={playing} onClick={togglePlay} className="pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-primary-text">
							<PlayPauseIcon playing={playing} size={14} />
						</Button>
						<Button variant="ghost" size="icon-sm" aria-label="다음 곡" onClick={() => selectTrack(trackIndex + 1)} className="pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-muted-foreground">
							<SkipDirectionIcon direction="next" size={13} />
						</Button>
					</div>
				</div>

				<div className="mt-4 space-y-0">
					<div className="flex items-center justify-between gap-3 border-b border-border-subtle py-2.5">
						<div className="flex min-w-0 items-center gap-2">
							<Volume2 size={14} className="shrink-0 text-primary-text" aria-hidden />
							<div className="min-w-0">
								<p className="text-xs font-semibold text-foreground">기본 볼륨</p>
								<p className="text-2xs text-muted-foreground">새로 재생을 시작할 때 적용해요.</p>
							</div>
						</div>
						<div className="flex shrink-0 items-center gap-2">
							<div className="relative h-1.5 w-20 rounded-full bg-surface-3">
								<span className="absolute inset-y-0 left-0 w-[80%] rounded-full bg-primary-control" />
								<span className="absolute left-[80%] top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface-1 bg-primary-control" />
							</div>
							<span className="w-8 text-right text-2xs font-bold tabular-nums text-foreground">80%</span>
						</div>
					</div>

					<div className="flex items-center justify-between gap-3 border-b border-border-subtle py-2.5">
						<div className="flex min-w-0 items-center gap-2">
							<Sparkles size={14} className="shrink-0 text-primary-text" aria-hidden />
							<div className="min-w-0">
								<p className="text-xs font-semibold text-foreground">오토믹스</p>
								<p className="text-xs text-muted-foreground">박자에 맞춰 다음 곡을 자연스럽게 이어요.</p>
							</div>
						</div>
						<DemoSwitch checked={automix} onChange={setAutomix} label="오토믹스" />
					</div>

					<div className="flex items-center justify-between gap-3 border-b border-border-subtle py-2.5">
						<div className="flex min-w-0 items-center gap-2">
							<Repeat2 size={14} className="shrink-0 text-primary-text" aria-hidden />
							<div className="min-w-0">
								<p className="text-xs font-semibold text-foreground">크로스페이드</p>
								<p className="text-xs text-muted-foreground">곡이 바뀔 때 볼륨을 서서히 넘겨요.</p>
							</div>
						</div>
						<DemoSwitch checked={crossfade} onChange={setCrossfade} label="크로스페이드" />
					</div>

					<div className="flex items-center justify-between gap-3 py-2.5 max-sm:hidden">
						<div className="flex min-w-0 items-center gap-2">
							<SlidersHorizontal size={14} className="shrink-0 text-primary-text" aria-hidden />
							<div className="min-w-0">
								<p className="text-xs font-semibold text-foreground">10밴드 EQ</p>
								<p className="text-xs text-muted-foreground">저장한 프리셋을 곡에 바로 적용해요.</p>
							</div>
						</div>
						<div className="flex shrink-0 gap-1">
							{FILTER_PRESETS.map((preset) => (
								<span key={preset} className="rounded-full bg-surface-2 px-2 py-1 text-2xs font-semibold text-muted-foreground ring-1 ring-border-subtle">
									{preset}
								</span>
							))}
						</div>
					</div>
				</div>

				<Button variant="secondary" size="sm" className="mt-auto w-full pointer-events-none" tabIndex={-1} aria-hidden>
					변경 사항 저장
				</Button>
			</section>
		</div>
	);
}
