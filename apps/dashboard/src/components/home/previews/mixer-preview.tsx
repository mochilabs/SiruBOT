"use client";

import { useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { Mic } from "lucide-react";

import { SiruIcon } from "@/components/home/siru-icon";
import { motionBase } from "@/components/motion/durations";
import { M3_EASE } from "@/components/motion/tokens";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const FILTER_PRESETS = [
	{ name: "bassboost", label: "베이스부스트", exclusive: null },
	{ name: "nightcore", label: "나이트코어", exclusive: "speed" },
	{ name: "vaporwave", label: "베이퍼웨이브", exclusive: "speed" },
	{ name: "8d", label: "8D", exclusive: null },
	{ name: "karaoke", label: "노래방", exclusive: null }
] as const;

const SPONSOR = { left: 32, width: 12 } as const;
const A_END = 62;
const B_START_CROSSFADE = 54;
const B_START_PLAIN = 66;
const PLAYHEAD_LOOP_SECONDS = 8;

const WAVE_BARS_A = 34;
const WAVE_BARS_B = 24;

const mixerRow =
	"flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-control bg-surface-1 px-3 py-2 transition-colors duration-fast hover:bg-surface-3/60";

function trackBarHeight(index: number, seed: number) {
	return 0.3 + 0.7 * Math.abs(Math.sin(index * 1.9 + seed) * Math.cos(index * 0.55 + seed * 0.5));
}

interface TrackEnvelopeProps {
	count: number;
	seed: number;
	bass: boolean;
	karaoke: boolean;
	className?: string;
}

function TrackEnvelope({ count, seed, bass, karaoke, className }: TrackEnvelopeProps) {
	return (
		<div className="flex h-full items-center justify-between" aria-hidden>
			{Array.from({ length: count }, (_, index) => {
				let level = trackBarHeight(index, seed) * 0.62;
				if (bass) level = Math.min(1, level * 1.55);
				if (karaoke && level > 0.5) level = 0.38;
				return (
					<span
						key={index}
						className={cn("rounded-full transition-[height,width] duration-base ease-standard", bass ? "w-[3px]" : "w-0.5", className)}
						style={{ height: `${Math.round(level * 100)}%` }}
					/>
				);
			})}
		</div>
	);
}

export function MixerPreview() {
	const shouldReduce = useReducedMotion();
	const [sponsorSkip, setSponsorSkip] = useState(true);
	const [crossfade, setCrossfade] = useState(true);
	const [ttsOverlay, setTtsOverlay] = useState(false);
	const [activeFilters, setActiveFilters] = useState<string[]>(["bassboost"]);

	const has = (name: string) => activeFilters.includes(name);
	const bass = has("bassboost");
	const karaoke = has("karaoke");
	const pan8d = has("8d");
	const density = has("nightcore") ? 1.5 : has("vaporwave") ? 0.65 : 1;
	const loopSeconds = has("nightcore") ? PLAYHEAD_LOOP_SECONDS * 0.65 : has("vaporwave") ? PLAYHEAD_LOOP_SECONDS * 1.4 : PLAYHEAD_LOOP_SECONDS;

	const bStart = crossfade ? B_START_CROSSFADE : B_START_PLAIN;
	const sponsorEnd = SPONSOR.left + SPONSOR.width;

	const playheadLeft = sponsorSkip ? ["0%", `${SPONSOR.left}%`, `${sponsorEnd}%`, "100%"] : ["0%", "100%"];
	const playheadTimes = sponsorSkip ? [0, SPONSOR.left / 100, SPONSOR.left / 100 + 0.01, 1] : [0, 1];

	const toggleFilter = (name: string, exclusive: string | null) => {
		setActiveFilters((current) => {
			if (current.includes(name)) return current.filter((active) => active !== name);
			const next = current.filter((active) => {
				const activePreset = FILTER_PRESETS.find((preset) => preset.name === active);
				if (!activePreset || !exclusive) return true;
				return activePreset.exclusive !== exclusive;
			});
			return [...next, name];
		});
	};

	return (
		<div className="flex h-full flex-col justify-between gap-2 rounded-card bg-surface-2 p-3 sm:p-4">
			<div className="space-y-2">
				<div className="flex items-center gap-2 px-1 pb-1">
					<SiruIcon name="spectrum" size={15} />
					<p className="text-xs font-bold text-foreground">믹서</p>
				</div>

			<div
				className="flex gap-2 rounded-control bg-surface-1 px-3 py-3"
				role="img"
				aria-label="재생 타임라인: 현재 곡과 다음 곡의 트랙 흐름, 스폰서 구간, 크로스페이드 겹침, 선택한 필터 효과"
			>
				<div className="flex shrink-0 flex-col gap-1.5 text-2xs font-semibold text-muted-foreground" aria-hidden>
					<span className="flex h-6 items-center">지금 곡</span>
					<span className="flex h-6 items-center">다음 곡</span>
				</div>

				<div className="relative min-w-0 flex-1">
					<div className="relative h-6">
						<div className="absolute inset-y-0 left-0" style={{ width: `${A_END}%` }}>
							<TrackEnvelope key={`a-${density}`} count={Math.round(WAVE_BARS_A * density)} seed={1} bass={bass} karaoke={karaoke} className="bg-primary-control" />
						</div>
						<div
							className={cn(
								"absolute inset-y-0 rounded-control-inner transition-colors duration-base",
								sponsorSkip ? "border border-dashed border-warning bg-surface-1" : "bg-warning/40",
							)}
							style={{ left: `${SPONSOR.left}%`, width: `${SPONSOR.width}%` }}
						/>
					</div>

					<div className="relative mt-1.5 h-6">
						<div
							className="absolute inset-y-0 transition-[left,width] duration-base ease-standard"
							style={{ left: `${bStart}%`, width: `${100 - bStart}%` }}
						>
							<TrackEnvelope key={`b-${density}`} count={Math.round(WAVE_BARS_B * density)} seed={4} bass={bass} karaoke={karaoke} className="bg-primary-control/50" />
						</div>
					</div>

					<div
						aria-hidden
						className={cn(
							"pointer-events-none absolute -inset-y-1 rounded-control-inner border-x border-dashed border-foreground/50 bg-foreground/10 transition-opacity duration-base",
							crossfade ? "opacity-100" : "opacity-0",
						)}
						style={{ left: `${B_START_CROSSFADE}%`, width: `${A_END - B_START_CROSSFADE}%`, height: "calc(3.25rem + 0.5rem)" }}
					/>

					<AnimatePresence initial={false}>
						{ttsOverlay && (
							<m.div
								key="tts-lane"
								initial={{ height: 0, opacity: 0 }}
								animate={{ height: "auto", opacity: 1 }}
								exit={{ height: 0, opacity: 0 }}
								transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
								className="overflow-hidden"
							>
								<div className="relative mt-1.5 h-6">
									<div className="absolute inset-y-0 flex items-center gap-1.5 rounded-control-inner bg-surface-2 px-2" style={{ left: "16%", width: "44%" }}>
										<Mic size={12} className="shrink-0 text-primary-text" aria-hidden />
										<span className="truncate text-2xs font-semibold text-foreground">후렴이에요!</span>
									</div>
								</div>
							</m.div>
						)}
						{pan8d && (
							<m.div
								key="pan-lane"
								initial={{ height: 0, opacity: 0 }}
								animate={{ height: "auto", opacity: 1 }}
								exit={{ height: 0, opacity: 0 }}
								transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
								className="overflow-hidden"
							>
								<div className="relative mt-1.5 flex h-6 items-center gap-1.5 text-2xs font-bold text-muted-foreground">
									<span aria-hidden>L</span>
									<div className="relative h-full flex-1">
										<div className="absolute inset-x-0 top-1/2 h-px bg-border-strong" />
										<m.span
											className="absolute top-1/2 -mt-1.5 -ml-1.5 h-3 w-3 rounded-full bg-primary-control"
											initial={{ left: "50%" }}
											animate={shouldReduce ? undefined : { left: ["50%", "6%", "94%", "50%"] }}
											transition={{ duration: 1.8, ease: "easeInOut", times: [0, 0.3, 0.7, 1] }}
											style={shouldReduce ? { left: "50%" } : undefined}
										/>
									</div>
									<span aria-hidden>R</span>
								</div>
							</m.div>
						)}
					</AnimatePresence>

					<m.div
						key={`playhead-${sponsorSkip}-${loopSeconds}`}
						aria-hidden
						className="pointer-events-none absolute -top-1 w-0.5 rounded-full bg-foreground"
						style={{ left: shouldReduce ? "20%" : "0%", height: "calc(3.25rem + 0.5rem)" }}
						animate={shouldReduce ? undefined : { left: playheadLeft }}
						transition={{ duration: loopSeconds, times: playheadTimes, ease: "linear", repeat: Infinity, repeatDelay: 0.8 }}
					/>
				</div>
			</div>

			<div className="space-y-1.5">
				<label className={mixerRow}>
					<span className="min-w-0 truncate text-sm font-medium text-foreground">스폰서 구간 자동 스킵</span>
					<Switch size="sm" checked={sponsorSkip} onChange={setSponsorSkip} aria-label="스폰서 구간 자동 스킵" />
				</label>
				<label className={mixerRow}>
					<span className="min-w-0 truncate text-sm font-medium text-foreground">크로스페이드</span>
					<Switch size="sm" checked={crossfade} onChange={setCrossfade} aria-label="크로스페이드" />
				</label>
				<label className={mixerRow}>
					<span className="min-w-0 truncate text-sm font-medium text-foreground">TTS 겹침</span>
					<Switch size="sm" checked={ttsOverlay} onChange={setTtsOverlay} aria-label="TTS 겹침" />
				</label>
			</div>
			</div>

			<div className="rounded-control bg-surface-1 px-3 py-2.5">
				<p className="text-2xs font-medium text-muted-foreground">필터</p>
				<div className="mt-2 flex flex-wrap gap-1.5">
					{FILTER_PRESETS.map((preset) => (
						<button
							key={preset.name}
							type="button"
							aria-pressed={activeFilters.includes(preset.name)}
							onClick={() => toggleFilter(preset.name, preset.exclusive)}
							className={cn(
								"min-h-8 cursor-pointer rounded-control px-2.5 py-1 text-2xs font-bold transition-[background-color,color,transform] duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] max-sm:min-h-11 max-sm:min-w-11",
								activeFilters.includes(preset.name)
									? "bg-primary-control text-primary-control-text shadow-sm"
									: "bg-surface-2 text-foreground shadow-control-boundary hover:bg-surface-3",
							)}
						>
							{preset.label}
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
