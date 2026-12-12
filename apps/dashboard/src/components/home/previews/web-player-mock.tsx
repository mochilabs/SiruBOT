"use client";

import { useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { useReducedMotion } from "framer-motion";
import { Heart, Volume2 } from "lucide-react";

import { useHomeTracks } from "@/components/home/home-tracks-context";
import { PlayPauseIcon, RepeatModeIcon, ShuffleIcon, SkipDirectionIcon, VolumeMuteIcon } from "@/components/motion/player-icons";
import { StatusDot } from "@/components/primitives/status-dot";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { fmtTime, PREVIEW_TAIL_SECONDS, type PreviewTrack, toSeconds } from "./tracks";

const QUEUE_SIZE = 3;

const startAt = (tracks: PreviewTrack[], index: number) => Math.max(0, toSeconds(tracks[index].duration) - PREVIEW_TAIL_SECONDS);

// design/player의 지금 재생 카드와 대기열을 줄인 목업이에요. 실제 플레이어와 연결되지 않아요.
export function WebPlayerMock() {
	const tracks = useHomeTracks();
	const reduceMotion = useReducedMotion();
	const { ref, inView } = useInView({ threshold: 0.25 });
	const [index, setIndex] = useState(0);
	const [seconds, setSeconds] = useState(() => startAt(tracks, 0));
	const [playing, setPlaying] = useState(true);
	const [skips, setSkips] = useState({ prev: 0, next: 0 });
	const [liked, setLiked] = useState(true);
	const track = tracks[index];
	const duration = toSeconds(track.duration);
	const queue = Array.from({ length: QUEUE_SIZE }, (_, offset) => tracks[(index + offset + 1) % tracks.length]);

	const go = (direction: "prev" | "next") => {
		const next = (index + (direction === "next" ? 1 : tracks.length - 1)) % tracks.length;
		setIndex(next);
		setSeconds(startAt(tracks, next));
		setSkips((current) => ({ ...current, [direction]: current[direction] + 1 }));
	};

	useEffect(() => {
		if (!inView || !playing || reduceMotion) return undefined;
		const timer = setInterval(() => {
			setSeconds((current) => current + 1);
		}, 1000);
		return () => clearInterval(timer);
	}, [inView, playing, reduceMotion]);

	useEffect(() => {
		if (seconds < duration) return;
		const next = (index + 1) % tracks.length;
		setIndex(next);
		setSeconds(startAt(tracks, next));
	}, [seconds, duration, index, tracks]);

	return (
		<div ref={ref} className="space-y-5 rounded-card bg-card p-5 shadow-md ring-1 ring-border-subtle">
			<div className="flex min-w-0 items-center gap-4">
				<div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-control bg-surface-2 sm:h-24 sm:w-24">
					<Image src={track.thumbnail} alt="" fill sizes="96px" className="object-cover" unoptimized />
				</div>
				<div className="min-w-0 flex-1 space-y-1">
					<div className="flex min-w-0 items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
						<span className="flex items-center gap-1.5">
							<StatusDot status={playing ? "ready" : "idle"} size="sm" />
							{playing ? "재생 중" : "일시정지"}
						</span>
						<span className="flex min-w-0 items-center gap-1">
							<Volume2 size={12} className="shrink-0" aria-hidden />
							<span className="truncate">음악-라운지</span>
						</span>
					</div>
					<div className="flex min-w-0 items-center gap-1">
						<p className="min-w-0 flex-1 truncate text-lg font-bold text-foreground sm:text-xl">{track.title}</p>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={liked ? "좋아요 취소" : "좋아요"}
							aria-pressed={liked}
							onClick={() => setLiked((value) => !value)}
							className={cn("shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11", liked ? "text-primary-text" : "text-muted-foreground")}
						>
							<Heart size={16} fill={liked ? "currentColor" : "none"} aria-hidden />
						</Button>
					</div>
					<p className="truncate text-sm text-muted-foreground">{track.artist}</p>
				</div>
			</div>

			<div className="space-y-1">
				<div className="relative h-2 rounded-full bg-surface-3">
					<span className="absolute inset-y-0 left-0 rounded-full bg-primary-control" style={{ width: `${Math.min(100, (seconds / duration) * 100).toFixed(2)}%` }} />
				</div>
				<div className="flex justify-between text-xs font-medium tabular-nums text-muted-foreground">
					<span>{fmtTime(Math.min(seconds, duration))}</span>
					<span>{track.duration}</span>
				</div>
			</div>

			<div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
				<div className="flex items-center gap-1">
					<Button variant="ghost" size="icon-sm" aria-label="셔플" className="text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11">
						<ShuffleIcon active={false} />
					</Button>
					<Button variant="ghost" size="icon-sm" aria-label="반복" className="text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11">
						<RepeatModeIcon mode="queue" />
					</Button>
				</div>
				<div className="flex items-center gap-2">
					<Button variant="ghost" size="icon" aria-label="이전 곡" onClick={() => go("prev")} className="text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11">
						<SkipDirectionIcon direction="prev" burstKey={skips.prev} />
					</Button>
					<Button
						variant="primary"
						size="icon-lg"
						aria-label={playing ? "일시정지" : "재생"}
						onClick={() => setPlaying((value) => !value)}
						className="rounded-full pointer-coarse:min-h-11 pointer-coarse:min-w-11"
					>
						<PlayPauseIcon playing={playing} />
					</Button>
					<Button variant="ghost" size="icon" aria-label="다음 곡" onClick={() => go("next")} className="text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11">
						<SkipDirectionIcon direction="next" burstKey={skips.next} />
					</Button>
				</div>
				<div className="flex items-center justify-end gap-2 max-sm:hidden">
					<VolumeMuteIcon level="high" className="shrink-0 text-muted-foreground" />
					<div className="relative h-1.5 w-20 rounded-full bg-surface-3">
						<span className="absolute inset-y-0 left-0 w-3/5 rounded-full bg-primary-control" />
					</div>
				</div>
			</div>

			<div className="border-t border-border-subtle pt-4">
				<p className="mb-2 flex items-center gap-2 text-sm font-bold text-foreground">
					대기열
					<span className="rounded-full bg-surface-3 px-2 py-0.5 text-2xs font-bold text-muted-foreground">{tracks.length - 1}곡</span>
				</p>
				<ol className="space-y-0.5 [counter-reset:queue]">
					{queue.map((item) => (
						<li
							key={item.title}
							className="flex items-center gap-3 rounded-row px-2 py-1.5 transition-colors duration-fast before:w-4 before:shrink-0 before:text-center before:text-xs before:font-bold before:tabular-nums before:text-muted-foreground [counter-increment:queue] before:content-[counter(queue)] hover:bg-surface-2"
						>
							<div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-control bg-surface-2">
								<Image src={item.thumbnail} alt="" fill sizes="36px" className="object-cover" unoptimized />
							</div>
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
								<p className="truncate text-xs text-muted-foreground">{item.artist}</p>
							</div>
							<span className="text-xs tabular-nums text-muted-foreground">{item.duration}</span>
						</li>
					))}
				</ol>
			</div>
		</div>
	);
}
