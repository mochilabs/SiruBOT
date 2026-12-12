"use client";

import { useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { THEME_PRESET_HEX, THEME_PRESET_LABELS, THEME_PRESETS, type ThemePreset } from "@sirubot/utils/guildSettingsContract";
import { useReducedMotion } from "framer-motion";
import { Hash, Pause, SkipBack, SkipForward } from "lucide-react";

import { useHomeTracks } from "@/components/home/home-tracks-context";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";


const CYCLE_MS = 2400;

// 서버가 고른 강조 색은 사용자 설정 색이라 토큰 대신 프리셋 hex를 그대로 써요.
export function AccentThemePreview() {
	const reduceMotion = useReducedMotion();
	const { ref, inView } = useInView({ threshold: 0.3 });
	const [preset, setPreset] = useState<ThemePreset>("pink");
	const [pinned, setPinned] = useState(false);
	const accent = THEME_PRESET_HEX[preset];
	const track = useHomeTracks()[1];

	useEffect(() => {
		if (!inView || pinned || reduceMotion) return undefined;
		const timer = setInterval(() => {
			setPreset((current) => THEME_PRESETS[(THEME_PRESETS.indexOf(current) + 1) % THEME_PRESETS.length]);
		}, CYCLE_MS);
		return () => clearInterval(timer);
	}, [inView, pinned, reduceMotion]);

	const tint = "transition-colors duration-slow";

	return (
		<div ref={ref} className="overflow-hidden rounded-card border border-border-subtle bg-discord-embed shadow-md">
			<div className="flex items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
				<Hash size={14} className="text-discord-text-muted" aria-hidden />
				<span className="text-xs font-semibold text-discord-text">음악-라운지</span>
			</div>

			<div className="space-y-4 p-4">
				<div className="flex gap-2.5">
					<div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full">
						<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="36px" className="object-cover" />
					</div>
					<div className="min-w-0 flex-1">
						<p className="flex items-center gap-2">
							<span className="text-sm font-semibold text-discord-text">시루</span>
							<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
						</p>
						<div className="relative mt-1 max-w-md overflow-hidden rounded-control bg-discord-bg p-3 pl-4">
							<span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", tint)} style={{ backgroundColor: accent }} />
							<div className="flex gap-3">
								<div className="min-w-0 flex-1">
									<p className="flex items-center gap-1.5 text-xs font-bold text-discord-text">
										<span aria-hidden className={cn("size-2 rounded-full", tint)} style={{ backgroundColor: accent }} />
										지금 재생 중
									</p>
									<p className="mt-1 truncate text-base font-bold text-discord-text">{track.title}</p>
									<p className="truncate text-xs text-discord-text-muted">{track.artist}</p>
								</div>
								<div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-control">
									<Image src={track.thumbnail} alt="" fill sizes="64px" className="object-cover" unoptimized />
								</div>
							</div>
							<div className="mt-3 h-1.5 rounded-full bg-discord-btn-active">
								<span className={cn("block h-full w-3/5 rounded-full", tint)} style={{ backgroundColor: accent }} />
							</div>
							<div aria-hidden className="mt-3 flex gap-1.5">
								<span className="flex h-8 w-10 items-center justify-center rounded-sm bg-discord-btn-active text-discord-text">
									<SkipBack size={13} fill="currentColor" />
								</span>
								<span className={cn("flex h-8 w-10 items-center justify-center rounded-sm text-discord-bg", tint)} style={{ backgroundColor: accent }}>
									<Pause size={13} fill="currentColor" />
								</span>
								<span className="flex h-8 w-10 items-center justify-center rounded-sm bg-discord-btn-active text-discord-text">
									<SkipForward size={13} fill="currentColor" />
								</span>
							</div>
						</div>
					</div>
				</div>

				<div role="radiogroup" aria-label="강조 색" className="grid grid-cols-3 gap-2 border-t border-discord-btn-active pt-4 sm:grid-cols-6">
					{THEME_PRESETS.map((item) => {
						const selected = item === preset;
						return (
							<button
								key={item}
								type="button"
								role="radio"
								aria-checked={selected}
								onClick={() => {
									setPinned(true);
									setPreset(item);
								}}
								className={cn(
									"flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control bg-surface-2 px-2 py-2 text-sm font-semibold text-foreground shadow-control-boundary transition-control hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
									selected && "ring-2 ring-ring",
								)}
							>
								<span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: THEME_PRESET_HEX[item] }} />
								{THEME_PRESET_LABELS[item]}
							</button>
						);
					})}
				</div>
			</div>
		</div>
	);
}
