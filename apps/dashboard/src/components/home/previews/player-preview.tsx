"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { Hash, Heart, ListMusic } from "lucide-react";

import { useHomeTracks } from "@/components/home/home-tracks-context";
import { SiruIcon } from "@/components/home/siru-icon";
import { motionBase, motionFast } from "@/components/motion/durations";
import { PlayPauseIcon, RepeatModeIcon, ShuffleIcon, SkipDirectionIcon } from "@/components/motion/player-icons";
import { M3_EASE } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

import { fmtTime, PREVIEW_TAIL_SECONDS, toSeconds } from "./tracks";

function pickNextTrackIndex(current: number, shuffle: boolean, count: number) {
	if (!shuffle || count <= 1) return (current + 1) % count;
	let candidate = current;
	while (candidate === current) {
		candidate = Math.floor(Math.random() * count);
	}
	return candidate;
}

export function PlayerPreview() {
	const tracks = useHomeTracks();
	const shouldReduce = useReducedMotion();
	const { ref, inView } = useInView({ triggerOnce: true, threshold: 0.25 });
	const [trackIndex, setTrackIndex] = useState(0);
	const [seconds, setSeconds] = useState(() => Math.max(0, toSeconds(tracks[0].duration) - PREVIEW_TAIL_SECONDS));
	const [paused, setPaused] = useState(false);
	const [repeatOne, setRepeatOne] = useState(false);
	const [shuffle, setShuffle] = useState(false);
	const [likedIndices, setLikedIndices] = useState<number[]>([0]);
	const [queueOpen, setQueueOpen] = useState(false);
	const [scrubbing, setScrubbing] = useState(false);
	const [bursts, setBursts] = useState({ prev: 0, next: 0, shuffle: 0 });
	const bump = (key: keyof typeof bursts) => setBursts((current) => ({ ...current, [key]: current[key] + 1 }));
	const barRef = useRef<HTMLDivElement>(null);

	const track = tracks[trackIndex];
	const durationSeconds = toSeconds(track.duration);
	const advancing = seconds >= durationSeconds;
	const isLiked = likedIndices.includes(trackIndex);

	const selectTrack = (nextIndex: number) => {
		const wrapped = (nextIndex + tracks.length) % tracks.length;
		setTrackIndex(wrapped);
		setSeconds(Math.max(0, toSeconds(tracks[wrapped].duration) - PREVIEW_TAIL_SECONDS));
	};

	const toggleLike = () => {
		setLikedIndices((prev) =>
			prev.includes(trackIndex) ? prev.filter((idx) => idx !== trackIndex) : [...prev, trackIndex],
		);
	};

	const scrubToClientX = (clientX: number) => {
		const bar = barRef.current;
		if (!bar) return;
		const rect = bar.getBoundingClientRect();
		if (rect.width <= 0) return;
		const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
		setSeconds(Math.round(ratio * durationSeconds));
	};

	const handleBarPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		event.currentTarget.setPointerCapture(event.pointerId);
		setScrubbing(true);
		scrubToClientX(event.clientX);
	};

	const handleBarPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		if (!scrubbing) return;
		scrubToClientX(event.clientX);
	};

	const handleBarPointerUp = () => {
		setScrubbing(false);
	};

	const handleBarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key === "ArrowRight") {
			event.preventDefault();
			setSeconds((s) => Math.min(durationSeconds, s + 5));
		} else if (event.key === "ArrowLeft") {
			event.preventDefault();
			setSeconds((s) => Math.max(0, s - 5));
		}
	};

	useEffect(() => {
		if (shouldReduce || !inView || paused || scrubbing) return undefined;
		const timer = setInterval(() => {
			setSeconds((current) => Math.min(current + 1, durationSeconds));
		}, 1000);
		return () => clearInterval(timer);
	}, [durationSeconds, inView, paused, scrubbing, shouldReduce]);

	useEffect(() => {
		if (shouldReduce || !inView || paused || scrubbing || !advancing) return undefined;
		const timer = setTimeout(() => {
			if (repeatOne) {
				setSeconds(Math.max(0, durationSeconds - PREVIEW_TAIL_SECONDS));
				return;
			}
			const next = pickNextTrackIndex(trackIndex, shuffle, tracks.length);
			setTrackIndex(next);
			setSeconds(Math.max(0, toSeconds(tracks[next].duration) - PREVIEW_TAIL_SECONDS));
		}, 900);
		return () => clearTimeout(timer);
	}, [advancing, durationSeconds, inView, paused, repeatOne, scrubbing, shouldReduce, shuffle, trackIndex, tracks]);

	const controlButton =
		"flex h-9 min-w-10 cursor-pointer items-center justify-center rounded-control-inner px-2.5 text-discord-text transition-[background-color,color,scale] duration-fast hover:bg-discord-btn-hover active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11";

	return (
		<div ref={ref} className="overflow-hidden rounded-card bg-discord-embed ring-1 ring-border-subtle">
			<div className="flex items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
				<Hash size={14} className="shrink-0 text-discord-text-muted" aria-hidden />
				<span className="text-xs font-semibold text-discord-text">음악-라운지</span>
			</div>

			<div className="flex flex-col gap-3.5 p-4 sm:p-5">
				<div className="flex gap-3.5">
					<div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
						<p className="text-2xs font-medium text-discord-text-muted">
							{paused ? "일시정지됨" : "재생 중"} · #음악-라운지
						</p>
						<AnimatePresence mode="wait" initial={false}>
							<m.div
								key={track.title}
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
							>
								<p className="line-clamp-2 text-sm font-bold leading-snug text-discord-text underline decoration-discord-text/20 underline-offset-2 sm:text-base">
									{track.title}
								</p>
							</m.div>
						</AnimatePresence>
						<p className="flex items-center gap-1.5 truncate text-2xs text-discord-text-muted">
							<SiruIcon name="cd" size={12} />
							<span className="truncate">{track.artist}</span>
							<span className="shrink-0 rounded-sm bg-discord-primary/15 px-1 font-semibold text-discord-light">@사용자</span>
						</p>
						<div className="flex items-center gap-2 pt-0.5 text-2xs tabular-nums text-discord-text-muted">
							<span className="shrink-0">
								{fmtTime(seconds)} / {track.duration}
							</span>
							<div
								ref={barRef}
								role="slider"
								tabIndex={0}
								aria-label="재생 위치 이동"
								aria-valuemin={0}
								aria-valuemax={durationSeconds}
								aria-valuenow={seconds}
								aria-valuetext={`${fmtTime(seconds)} / ${track.duration}`}
								onPointerDown={handleBarPointerDown}
								onPointerMove={handleBarPointerMove}
								onPointerUp={handleBarPointerUp}
								onPointerCancel={handleBarPointerUp}
								onKeyDown={handleBarKeyDown}
								className="group relative flex h-11 flex-1 cursor-pointer touch-none items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-5"
							>
								<div className="h-1.5 w-full overflow-hidden rounded-full bg-discord-btn-active transition-[height] duration-fast group-hover:h-2">
									<m.div
										className="h-full rounded-full bg-primary-control"
										animate={{ width: `${(seconds / durationSeconds) * 100}%` }}
										transition={scrubbing || shouldReduce ? { duration: 0 } : { duration: 0.9, ease: "linear" }}
									/>
								</div>
							</div>
						</div>
					</div>
					<div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-control border border-discord-btn-active sm:h-24 sm:w-24">
						<AnimatePresence mode="popLayout" initial={false}>
							<m.div
								key={track.thumbnail}
								className="absolute inset-0"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: motionBase }}
							>
								<Image src={track.thumbnail} alt="" fill loading="eager" className="object-cover" sizes="96px" unoptimized />
							</m.div>
						</AnimatePresence>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
					<button
						type="button"
						aria-label="이전 곡"
						onClick={() => {
							selectTrack(trackIndex - 1);
							bump("prev");
						}}
						className={cn(controlButton, "bg-discord-btn-active")}
					>
						<SkipDirectionIcon direction="prev" size={14} burstKey={bursts.prev} />
					</button>
					<button
						type="button"
						aria-label={paused ? "재생" : "일시정지"}
						aria-pressed={paused}
						onClick={() => setPaused((prev) => !prev)}
						className={cn(
							controlButton,
							paused ? "bg-primary-control text-primary-control-text hover:bg-primary-control-hover" : "bg-discord-btn-active",
						)}
					>
						<PlayPauseIcon playing={!paused} size={14} />
					</button>
					<button
						type="button"
						aria-label="다음 곡"
						onClick={() => {
							selectTrack(pickNextTrackIndex(trackIndex, shuffle, tracks.length));
							bump("next");
						}}
						className={cn(controlButton, advancing ? "bg-discord-btn-hover" : "bg-discord-btn-active")}
					>
						<SkipDirectionIcon direction="next" size={14} burstKey={bursts.next} />
					</button>
					<button
						type="button"
						aria-label="셔플 재생"
						aria-pressed={shuffle}
						onClick={() => {
							setShuffle((prev) => !prev);
							bump("shuffle");
						}}
						className={cn(
							controlButton,
							shuffle ? "bg-primary-control text-primary-control-text hover:bg-primary-control-hover" : "bg-discord-btn-active",
						)}
					>
						<ShuffleIcon active={shuffle} burstKey={bursts.shuffle} size={14} />
					</button>
					<button
						type="button"
						aria-label="한 곡 반복"
						aria-pressed={repeatOne}
						onClick={() => setRepeatOne((prev) => !prev)}
						className={cn(
							controlButton,
							repeatOne ? "bg-primary-control text-primary-control-text hover:bg-primary-control-hover" : "bg-discord-btn-active",
						)}
					>
						<RepeatModeIcon mode={repeatOne ? "track" : "off"} size={14} />
					</button>
					<button
						type="button"
						aria-label="좋아요"
						aria-pressed={isLiked}
						onClick={toggleLike}
						className={cn(
							controlButton,
							isLiked ? "bg-primary-control/20 text-primary-text hover:bg-primary-control/30" : "bg-discord-btn-active",
						)}
					>
						<m.span
							key={isLiked ? "liked" : "idle"}
							className="flex"
							initial={false}
							animate={{ scale: 1 }}
							transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
						>
							<Heart size={13} fill={isLiked ? "currentColor" : "none"} aria-hidden />
						</m.span>
					</button>
					<button
						type="button"
						aria-expanded={queueOpen}
						onClick={() => setQueueOpen((prev) => !prev)}
						className={cn(
							controlButton,
							"gap-1.5 text-2xs font-semibold",
							queueOpen ? "bg-primary-control text-primary-control-text hover:bg-primary-control-hover" : "bg-discord-btn-active",
						)}
					>
						<ListMusic size={13} aria-hidden className={cn("transition-transform duration-base ease-standard", queueOpen && "-rotate-12 scale-110")} />
						대기열 ({tracks.length})
					</button>
				</div>

				<AnimatePresence initial={false}>
					{queueOpen && (
						<m.ul
							initial={shouldReduce ? false : { height: 0, opacity: 0 }}
							animate={{ height: "auto", opacity: 1 }}
							exit={shouldReduce ? undefined : { height: 0, opacity: 0 }}
							transition={{ duration: motionFast, ease: M3_EASE.effectsFast }}
							className="overflow-hidden border-t border-discord-btn-active pt-2.5"
						>
							<div className="space-y-1">
								{tracks.map((item, idx) => {
									const isPlaying = idx === trackIndex;
									return (
										<li key={item.title}>
											<button
												type="button"
												onClick={() => selectTrack(idx)}
												className={cn(
													"flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-control-inner px-2.5 py-1.5 text-left text-xs transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
													isPlaying
														? "bg-discord-btn-active font-bold text-discord-text"
														: "text-discord-text-muted hover:bg-discord-bg hover:text-discord-text",
												)}
											>
												<span className="w-4 shrink-0 text-2xs tabular-nums">{idx + 1}</span>
												<span className="min-w-0 flex-1 truncate">{item.title}</span>
												<span className="shrink-0 text-2xs tabular-nums">{item.duration}</span>
											</button>
										</li>
									);
								})}
							</div>
						</m.ul>
					)}
				</AnimatePresence>

				<div className="flex items-center justify-between border-t border-discord-btn-active pt-2.5 text-2xs text-discord-text-muted">
					<span className="inline-flex items-center gap-2">
						<span className="inline-flex items-center gap-1">
							<SiruIcon name="radioWave" size={12} />
							음성 서버-1
						</span>
						<span className="inline-flex items-center gap-1">
							<SiruIcon name="volumeUp" size={12} />
							100%
						</span>
					</span>
					<span className="font-semibold tabular-nums text-discord-light">
						{repeatOne ? "한 곡 반복" : `${trackIndex + 1} / ${tracks.length}`}
					</span>
				</div>
			</div>
		</div>
	);
}
