"use client";

import { useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import { useReducedMotion } from "framer-motion";
import { Pause, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MESSAGES = ["여기 후렴 진짜 좋다", "다음 곡은 누가 골랐어?", "나 5분만 있다가 올게"] as const;

const CHAR_MS = 130;
const REST_CHARS = 10;
const BARS = Array.from({ length: 40 }, (_, index) => 30 + Math.round(70 * Math.abs(Math.sin(index * 1.3) * Math.cos(index * 0.37))));

function Lane({ label, level, tone }: { label: string; level: number; tone: string }) {
	return (
		<div className="flex items-center gap-4">
			<span className="w-14 shrink-0 text-xs font-semibold text-muted-foreground">{label}</span>
			<div aria-hidden className="flex h-12 min-w-0 flex-1 items-center gap-[3px]">
				{BARS.map((height, index) => (
					<span
						key={index}
						className={cn("flex-1 rounded-full transition-[height] duration-slow ease-standard", tone)}
						style={{ height: `${Math.max(8, height * level)}%` }}
					/>
				))}
			</div>
		</div>
	);
}

export function ChatTtsPreview() {
	const reduceMotion = useReducedMotion();
	const { ref, inView } = useInView({ threshold: 0.3 });
	const [paused, setPaused] = useState(false);
	const [mounted, setMounted] = useState(false);
	const [{ index, chars }, setProgress] = useState({ index: 0, chars: 0 });
	useEffect(() => setMounted(true), []);
	const message = MESSAGES[index];
	const read = mounted && reduceMotion ? message.length : Math.min(chars, message.length);
	const speaking = !paused && read < message.length;

	useEffect(() => {
		if (!inView || paused || reduceMotion) return undefined;
		const timer = setInterval(() => {
			setProgress((current) =>
				current.chars < MESSAGES[current.index].length + REST_CHARS
					? { ...current, chars: current.chars + 1 }
					: { index: (current.index + 1) % MESSAGES.length, chars: 0 },
			);
		}, CHAR_MS);
		return () => clearInterval(timer);
	}, [inView, paused, reduceMotion]);

	return (
		<div ref={ref} className="relative rounded-card bg-surface-1 p-5 ring-1 ring-border-subtle sm:p-8">
			<Button
				variant="icon"
				size="icon-sm"
				aria-label={paused ? "데모 재생" : "데모 일시정지"}
				onClick={() => setPaused((value) => !value)}
				className="absolute right-4 top-4 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
			>
				{paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
			</Button>

			<p className="mb-8 min-h-[4.5rem] pr-12 break-keep text-2xl font-extrabold leading-snug tracking-tight sm:text-3xl">
				<span className="text-foreground">{message.slice(0, read)}</span>
				<span className="text-muted-foreground/40">{message.slice(read)}</span>
			</p>

			<div className="space-y-2">
				<Lane label="읽어주기" level={speaking ? 1 : 0.08} tone="bg-primary-control" />
				<Lane label="음악" level={speaking ? 0.3 : 0.85} tone="bg-border-strong" />
			</div>
		</div>
	);
}
