"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { ListMusic, X } from "lucide-react";

import { PlayPauseIcon, SkipDirectionIcon } from "@/components/motion/player-icons";
import { Portal } from "@/components/overlay/portal";
import { Button } from "@/components/ui/button";
import { SafeArtwork } from "@/components/ui/safe-artwork";
import { cn } from "@/lib/utils";

/** Toasts and the scroll button read this to stay above the bar. */
const HEIGHT_VAR = "--player-bar-h";

const TRACK_CLASS = "flex min-w-0 flex-1 items-center gap-3 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11";

function usePublishedHeight() {
	const observerRef = useRef<ResizeObserver | null>(null);
	return useCallback((node: HTMLDivElement | null) => {
		observerRef.current?.disconnect();
		const root = document.documentElement.style;
		if (!node || typeof ResizeObserver === "undefined") {
			root.removeProperty(HEIGHT_VAR);
			return;
		}
		observerRef.current = new ResizeObserver(() => root.setProperty(HEIGHT_VAR, `${node.offsetHeight}px`));
		observerRef.current.observe(node);
	}, []);
}

export function PlayerBar({
	artworkUrl,
	title,
	artist,
	href,
	onActivate,
	activateLabel,
	paused,
	onTogglePause,
	onSkip,
	skipLoading,
	disabled,
	notice,
	progress,
	onClose,
	className,
}: {
	artworkUrl: string | null | undefined;
	title: string | null | undefined;
	artist: string | null | undefined;
	href?: string;
	onActivate?: () => void;
	activateLabel?: string;
	paused: boolean;
	onTogglePause: () => void;
	onSkip: () => void;
	skipLoading: boolean;
	disabled: boolean;
	notice?: string | null;
	/** 0 to 1, or null when the length is unknown. */
	progress: number | null;
	onClose?: () => void;
	className?: string;
}) {
	const ref = usePublishedHeight();
	const [skipBurst, setSkipBurst] = useState(0);
	const track = (
		<>
			<SafeArtwork
				src={artworkUrl}
				alt=""
				className="h-10 w-10 shrink-0 rounded-control bg-surface-1 object-cover"
				fallback={
					<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-1 text-muted-foreground">
						<ListMusic size={16} aria-hidden />
					</span>
				}
			/>
			<span className="min-w-0 flex-1">
				<span className="block truncate text-sm font-bold">{title}</span>
				<span className="block truncate text-xs text-muted-foreground">{artist ?? "아티스트 정보 없음"}</span>
			</span>
		</>
	);

	return (
		<Portal>
			<div
				ref={ref}
				role="region"
				aria-label="미니 플레이어"
				className={cn(
					"fixed inset-x-(--dock-inset) bottom-(--float-bottom) z-(--z-float) mx-auto max-w-(--dock-max-w) overflow-hidden rounded-card py-2 pl-2 pr-1 text-foreground shadow-lg glass-chrome animate-savebar-in",
					className,
				)}
			>
				<div className="flex items-center gap-1">
					{href ? (
						<Link href={href} className={TRACK_CLASS}>
							{track}
						</Link>
					) : (
						<button type="button" onClick={onActivate} aria-label={activateLabel} className={TRACK_CLASS}>
							{track}
						</button>
					)}
					<Button
						variant="primary"
						size="icon"
						className="ml-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
						icon={<PlayPauseIcon playing={!paused} />}
						onClick={onTogglePause}
						disabled={disabled}
						aria-label={paused ? "재생" : "일시정지"}
					/>
					<Button
						variant="ghost"
						size="icon"
						className="text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
						icon={<SkipDirectionIcon direction="next" burstKey={skipBurst} />}
						onClick={() => {
							setSkipBurst((n) => n + 1);
							onSkip();
						}}
						loading={skipLoading}
						disabled={disabled}
						aria-label="다음 곡"
					/>
					{onClose && (
						<Button
							variant="ghost"
							size="icon"
							className="text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
							icon={<X size={16} aria-hidden />}
							onClick={onClose}
							aria-label="미니 플레이어 닫기"
						/>
					)}
				</div>
				{notice && (
					<p role="status" className="px-1 pt-1 text-xs text-muted-foreground">
						{notice}
					</p>
				)}
				{progress !== null && (
					<span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-surface-1">
						<span className="block h-full bg-primary-control" style={{ width: `${Math.min(100, Math.max(0, progress) * 100)}%` }} />
					</span>
				)}
			</div>
		</Portal>
	);
}
