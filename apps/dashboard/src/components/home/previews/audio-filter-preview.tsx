"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import { EQ_DB_MAX } from "@sirubot/utils/audioFilters";
import { useReducedMotion } from "framer-motion";

import { FilterEqGraph } from "@/components/player/filter-eq-graph";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// 게인은 -1 ~ 1 비율이고, 그래프에는 dB로 바꿔 그려요.
const PRESETS = [
	{ name: "베이스 부스트", detail: "10밴드 EQ", gains: [0.8, 0.7, 0.5, 0.25, 0, -0.1, -0.1, 0, 0.1, 0.15], speed: 1, karaoke: false },
	{ name: "나이트코어", detail: "속도 1.25× · 음높이 올림", gains: [0.1, 0.1, 0, 0, 0.1, 0.2, 0.35, 0.5, 0.55, 0.5], speed: 1.25, karaoke: false },
	{ name: "노래방", detail: "보컬 줄이기 · 가사 따라 부르기", gains: [0.3, 0.25, 0.1, -0.4, -0.7, -0.75, -0.5, -0.1, 0.1, 0.2], speed: 1, karaoke: true },
] as const;

// 예시용으로 지어낸 가사예요.
const LYRICS = ["창문 너머 불빛이 번지면", "오늘 밤 노래는 너에게 맡길게", "볼륨을 조금만 더 올려 줘", "우리 이 노래 끝까지 같이 가"] as const;

const LINE_MS = 1800;
const MORPH_MS = 500;
const toDb = (gains: readonly number[]) => gains.map((gain) => Math.round(gain * EQ_DB_MAX * 10) / 10);
const PRESET_MS = LINE_MS * LYRICS.length;

export function AudioFilterPreview() {
	const reduceMotion = useReducedMotion();
	const { ref, inView } = useInView({ threshold: 0.3 });
	const [presetIndex, setPresetIndex] = useState(0);
	const [line, setLine] = useState(0);
	const [word, setWord] = useState(0);
	const [pinned, setPinned] = useState(false);
	const preset = PRESETS[presetIndex];
	const running = inView && !reduceMotion;
	const words = LYRICS[line].split(" ");

	useEffect(() => {
		if (!running || pinned) return undefined;
		const timer = setInterval(() => setPresetIndex((current) => (current + 1) % PRESETS.length), PRESET_MS / PRESETS[presetIndex].speed);
		return () => clearInterval(timer);
	}, [running, pinned, presetIndex]);

	useEffect(() => {
		if (!running) return undefined;
		const step = LINE_MS / preset.speed / (words.length + 1);
		const timer = setInterval(() => {
			setWord((current) => {
				if (current < words.length) return current + 1;
				setLine((value) => (value + 1) % LYRICS.length);
				return 0;
			});
		}, step);
		return () => clearInterval(timer);
	}, [running, preset.speed, words.length]);

	const [bands, setBands] = useState(() => toDb(PRESETS[0].gains));
	const bandsRef = useRef(bands);
	bandsRef.current = bands;

	// 프리셋이 바뀌면 지금 곡선에서 새 곡선으로 부드럽게 옮겨가요.
	useEffect(() => {
		const from = bandsRef.current;
		const to = toDb(PRESETS[presetIndex].gains);
		if (reduceMotion) {
			setBands(to);
			return undefined;
		}
		const start = performance.now();
		let frame = 0;
		const tick = (now: number) => {
			const t = Math.min(1, (now - start) / MORPH_MS);
			const eased = 1 - (1 - t) ** 3;
			setBands(to.map((db, index) => from[index] + (db - from[index]) * eased));
			if (t < 1) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [presetIndex, reduceMotion]);

	const choose = (index: number) => {
		setPinned(true);
		setPresetIndex(index);
	};

	return (
		<div ref={ref} className="rounded-card bg-surface-1 p-5 ring-1 ring-border-subtle sm:p-8">
			<div className="flex flex-wrap items-end justify-between gap-3" aria-live="polite">
				<div>
					<p className="text-xs font-semibold text-muted-foreground">오디오 필터</p>
					<p className="mt-2 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{preset.name}</p>
					<p className="mt-1 text-sm font-semibold text-primary-text">{preset.detail}</p>
				</div>
				<div className="flex gap-1.5" role="group" aria-label="필터 선택">
					{PRESETS.map((item, index) => (
						<Button
							key={item.name}
							variant="state-toggle"
							size="sm"
							active={index === presetIndex}
							aria-pressed={index === presetIndex}
							onClick={() => choose(index)}
							className="pointer-coarse:min-h-11"
						>
							{item.name}
						</Button>
					))}
				</div>
			</div>

			<div className="mt-8">
				<FilterEqGraph
					bands={bands}
					onDraftChange={(next) => {
						setPinned(true);
						setBands(next);
					}}
					onCommit={setBands}
				/>
			</div>

			<div className="mt-8 border-t border-border-subtle pt-5">
				<p className="mb-3 text-xs font-semibold text-muted-foreground">
					싱크 가사
				</p>
				<div className="space-y-1.5">
					{[-1, 0, 1].map((offset) => {
						const index = (line + offset + LYRICS.length) % LYRICS.length;
						const current = offset === 0;
						return (
							<p
								key={offset}
								className={cn(
									"break-keep font-bold transition-colors duration-base",
									current ? "text-lg text-foreground sm:text-xl" : "text-sm text-muted-foreground/50",
								)}
							>
								{current && preset.karaoke
									? LYRICS[index].split(" ").map((text, wordIndex) => (
											<span key={`${index}-${text}`} className={cn("transition-colors duration-fast", wordIndex < word ? "text-primary-text" : "text-muted-foreground")}>
												{text}{" "}
											</span>
										))
									: LYRICS[index]}
							</p>
						);
					})}
				</div>
			</div>
		</div>
	);
}
