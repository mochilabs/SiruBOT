"use client";

import { useEffect, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { m, useReducedMotion } from "framer-motion";
import { Info } from "lucide-react";

import { M3_SPRING } from "@/components/motion/tokens";
import { RefreshSpinIcon } from "@/components/motion/ui-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Song = `${"A" | "B" | "C"}${number}`;

// Each step adds one song. The first song of a lane is the one playing; the right lane follows the bot's fairQueue.ts.
const ADDED: readonly Song[] = ["A1", "A2", "A3", "B1", "B2", "C1"];
const FAIR_STEPS: readonly (readonly Song[])[] = [
	["A1"],
	["A1", "A2"],
	["A1", "A2", "A3"],
	["A1", "B1", "A2", "A3"],
	["A1", "B1", "A2", "B2", "A3"],
	["A1", "B1", "C1", "A2", "B2", "A3"],
];
const LANES = [
	{ label: "껐을 때", x: 0, order: (step: number): readonly Song[] => ADDED.slice(0, step + 1) },
	{ label: "켰을 때", x: 148, order: (step: number): readonly Song[] => FAIR_STEPS[step] ?? [] },
] as const;
const LAST_STEP = ADDED.length - 1;
const STEP_MS = 750;

const LANE_W = 144;
const ROW_H = 26;
const ROW_GAP = 5;
const PAD = 8;
const STAGE_H = PAD * 2 + ADDED.length * ROW_H + (ADDED.length - 1) * ROW_GAP;
const rowY = (index: number) => PAD + index * (ROW_H + ROW_GAP);

const PERSON_CLASS = { A: "fill-primary-control", B: "fill-info", C: "fill-warning" } as const;

function SongRow({ song, x, index }: { song: Song; x: number; index: number }) {
	const person = song[0] as keyof typeof PERSON_CLASS;
	const playing = index === 0;
	return (
		<m.g
			initial={{ x: x + PAD, y: STAGE_H, opacity: 0 }}
			animate={{ x: x + PAD, y: rowY(index), opacity: 1 }}
			transition={{ ...M3_SPRING.expressive.slowSpatial, opacity: M3_SPRING.expressive.defaultEffects }}
		>
			<rect width={LANE_W - PAD * 2} height={ROW_H} rx={8} className={playing ? "fill-accent" : "fill-surface-1"} />
			<circle cx={15} cy={ROW_H / 2} r={8.5} className={PERSON_CLASS[person]} />
			<text x={15} y={ROW_H / 2 + 4} textAnchor="middle" className="fill-background text-2xs font-bold">
				{person}
			</text>
			<rect x={31} y={ROW_H / 2 - 3} width={person === "B" ? 56 : 68} height={6} rx={3} className={playing ? "fill-primary-control" : "fill-surface-3"} />
		</m.g>
	);
}

/** Songs drop into both queues at once; it plays once and rests on the result. */
function FairQueueAnimation() {
	const reduce = useReducedMotion();
	const [step, setStep] = useState(0);
	const [run, setRun] = useState(0);
	const shown = reduce ? LAST_STEP : step;
	const done = shown === LAST_STEP;

	useEffect(() => {
		if (reduce || step >= LAST_STEP) return;
		const timer = setTimeout(() => setStep((current) => current + 1), STEP_MS);
		return () => clearTimeout(timer);
	}, [reduce, step, run]);

	return (
		<>
			<svg viewBox={`0 0 ${LANE_W * 2 + 4} ${STAGE_H}`} className="block h-auto w-full" role="img" aria-label="A가 세 곡, B가 두 곡, C가 한 곡을 넣었을 때의 순서. 껐을 때는 C의 곡이 여섯 번째, 켰을 때는 세 번째로 나와요.">
				{LANES.map(({ label, x, order }) => (
					<g key={label}>
						<rect x={x} width={LANE_W} height={STAGE_H} rx={14} className="fill-surface-2" />
						{order(shown).map((song, index) => (
							<SongRow key={`${run}-${song}`} song={song} x={x} index={index} />
						))}
					</g>
				))}
			</svg>
			<div className="mt-2 grid grid-cols-2 gap-1 text-center">
				{LANES.map(({ label, order }, lane) => (
					<p key={label} className="text-xs font-medium text-muted-foreground">
						<span className="block text-sm font-bold text-foreground">{label}</span>
						<span className={cn("transition-opacity duration-effects-default", done ? "opacity-100" : "opacity-0", lane === 1 && "font-semibold text-primary-text")}>
							C는 {order(LAST_STEP).indexOf("C1")}곡 뒤에 들어요
						</span>
					</p>
				))}
			</div>
			{!reduce && (
				<Button
					variant="ghost"
					size="sm"
					className="mt-2 w-full pointer-coarse:min-h-11"
					icon={<RefreshSpinIcon burstKey={run} size={14} />}
					onClick={() => {
						setStep(0);
						setRun((current) => current + 1);
					}}
				>
					다시 보기
				</Button>
			)}
		</>
	);
}

export function FairQueueInfoTip() {
	return (
		<Popover.Root>
			<Popover.Trigger
				render={
					<Button
						variant="ghost"
						size="icon-xs"
						className="text-muted-foreground hover:text-foreground pointer-coarse:size-11"
						icon={<Info size={14} aria-hidden />}
						aria-label="페어큐 설명 보기"
					/>
				}
			/>
			<Popover.Portal>
				<Popover.Positioner sideOffset={8} align="start" collisionPadding={8} className="isolate z-(--z-popover-high) outline-none">
					<Popover.Popup className="pop-in w-80 max-w-[calc(100vw-1rem)] origin-(--transform-origin) rounded-menu border-0 bg-popover p-3.5 text-popover-foreground shadow-2xl outline-none">
						<Popover.Title className="text-sm font-bold text-foreground">페어큐 (FairQueue™)</Popover.Title>
						<Popover.Description className="mt-1 mb-2.5 text-xs font-medium leading-relaxed text-muted-foreground">
							한 사람이 여러 곡을 넣어도 다른 사람 곡이 사이사이에 나와요. 맨 위가 지금 나오는 곡이에요.
						</Popover.Description>
						<FairQueueAnimation />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
