"use client";

import { m } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

import { InfoTip, useLoopStep } from "./info-tip";

const COPY = {
	silenceSkip: {
		title: "무음 스킵",
		description: "곡 끝의 무음을 건너뛰고 바로 다음 곡으로 넘어가요.",
	},
	crossfade: {
		title: "크로스페이드",
		description: "지금 곡이 끝나기 전에 다음 곡을 겹쳐요.",
	},
	automix: {
		title: "자동 믹스",
		description: "다음 곡의 빠르기를 맞춰 박자를 겹쳐요.",
	},
	normalization: {
		title: "볼륨 정규화",
		description: "큰 곡만 소리를 줄여서 비슷하게 맞춰요.",
	},
} as const satisfies Record<string, { title: string; description: string }>;

export type MixerInfoKind = keyof typeof COPY;

const GRAPH_W = 240;
const GRAPH_H = 56;
const BAR_COUNT = 32;
const BAR_PITCH = GRAPH_W / BAR_COUNT;
const BAR_WIDTH = 5;
const MID_Y = GRAPH_H / 2;
const MAX_AMP = MID_Y - 3;

function barLevel(i: number): number {
	const wave = Math.sin(i * 1.7) + Math.sin(i * 0.43 + 1.2) * 0.6;
	return 0.3 + 0.7 * (0.5 + wave / 3.2);
}

function Bars({ from, to, envelope, className }: { from: number; to: number; envelope: (i: number) => number; className: string }) {
	return (
		<g className={className}>
			{Array.from({ length: BAR_COUNT }, (_, i) => {
				if (i < from || i > to) return null;
				const env = envelope(i);
				if (env <= 0.04) return null;
				const amp = MAX_AMP * barLevel(i) * env;
				return <rect key={i} x={i * BAR_PITCH + (BAR_PITCH - BAR_WIDTH) / 2} y={MID_Y - amp} width={BAR_WIDTH} height={amp * 2} rx={2.5} />;
			})}
		</g>
	);
}

function SweepLine() {
	return <m.div className="absolute inset-y-0 w-px bg-foreground/70" initial={false} animate={{ left: ["0%", "100%"] }} transition={{ duration: 3, repeat: Infinity, ease: "linear" }} aria-hidden />;
}

/** A visible box with room inside, so its rounded corners never cut the drawing. */
function GraphFrame({ height = GRAPH_H, label, sweep = false, children }: { height?: number; label?: string; sweep?: boolean; children: React.ReactNode }) {
	return (
		<div className="rounded-card bg-surface-2 p-3">
			<div className="relative">
				<svg viewBox={`0 0 ${GRAPH_W} ${height}`} className="block h-auto w-full" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
					{children}
				</svg>
				{sweep && <SweepLine />}
			</div>
		</div>
	);
}

function CrossfadeGraph() {
	const FADE_BARS = 9;
	const fadeStart = 12;
	const aEnv = (i: number) => (i < fadeStart ? 1 : Math.max(0, 1 - (i - fadeStart + 1) / FADE_BARS));
	const bEnv = (i: number) => (i < fadeStart ? 0 : Math.min(1, (i - fadeStart + 1) / FADE_BARS));

	return (
		<GraphFrame sweep>
			<rect x={fadeStart * BAR_PITCH} y={0} width={FADE_BARS * BAR_PITCH} height={GRAPH_H} className="fill-accent/30" />
			<Bars from={0} to={fadeStart + FADE_BARS} envelope={aEnv} className="fill-primary-control" />
			<Bars from={fadeStart} to={BAR_COUNT - 1} envelope={bEnv} className="fill-muted-foreground" />
		</GraphFrame>
	);
}

function SilenceSkipGraph() {
	const seam = BAR_COUNT / 2;

	return (
		<GraphFrame sweep>
			<Bars from={0} to={seam - 1} envelope={() => 1} className="fill-primary-control" />
			<Bars from={seam} to={BAR_COUNT - 1} envelope={() => 1} className="fill-muted-foreground" />
			<line x1={seam * BAR_PITCH - BAR_PITCH / 2} y1={4} x2={seam * BAR_PITCH - BAR_PITCH / 2} y2={GRAPH_H - 4} className="stroke-border-strong" strokeWidth={1.5} strokeDasharray="3 3" />
		</GraphFrame>
	);
}

const LANE_H = 36;
const MIX_H = LANE_H * 2 + 4;
/** Every fourth bar is the beat, drawn taller. */
const BEAT = 4;
const MIX_FROM = 12;
const MIX_TO = 20;
const MIX_BEATS = [12, 16, 20];
const barX = (i: number) => i * BAR_PITCH + (BAR_PITCH - BAR_WIDTH) / 2;
/** Where the next song's bars are before its tempo is matched: slower and late. */
const looseX = (i: number) => barX(MIX_FROM) + 17 + (i - MIX_FROM) * BAR_PITCH * 1.24;
const beatLevel = (i: number) => (i % BEAT === 0 ? 1 : 0.24 + 0.3 * barLevel(i));
/** 1 at the start of the mix, 0 at its end. */
const fadeOut = (i: number) => Math.min(1, Math.max(0, 1 - (i - MIX_FROM) / (MIX_TO + 1 - MIX_FROM)));

/** The next song slides in until its beats lock onto the current song's, then the playhead crosses over. */
function AutomixGraph() {
	const { step, run } = useLoopStep({ steps: 2, stepMs: 1100, holdMs: 4200 });
	const locked = step === 1;
	const bar = (i: number, lane: 0 | 1, level: number) => {
		const height = Math.max(4, (LANE_H - 6) * beatLevel(i) * level);
		return { y: lane * (LANE_H + 4) + (LANE_H - height) / 2, width: BAR_WIDTH, height, rx: BAR_WIDTH / 2 };
	};
	return (
		<GraphFrame height={MIX_H} label="다음 곡이 빠르기를 맞추며 들어와 박자가 겹치고, 그대로 다음 곡으로 넘어가요.">
			{MIX_BEATS.map((i) => (
				<m.rect key={i} x={barX(i) - 2.5} y={0} width={BAR_WIDTH + 5} height={MIX_H} rx={5} className="fill-accent" initial={false} animate={{ opacity: locked ? 1 : 0 }} transition={{ ...M3_SPRING.expressive.slowEffects, delay: locked ? 0.35 : 0 }} />
			))}
			{Array.from({ length: MIX_TO + 1 }, (_, i) => (
				<rect key={i} x={barX(i)} {...bar(i, 0, 0.2 + 0.8 * fadeOut(i))} className="fill-primary-control" />
			))}
			{Array.from({ length: BAR_COUNT - MIX_FROM }, (_, index) => {
				const i = index + MIX_FROM;
				return <m.rect key={i} {...bar(i, 1, 1 - 0.8 * fadeOut(i))} className="fill-muted-foreground" initial={false} animate={{ x: locked ? barX(i) : looseX(i) }} transition={M3_SPRING.expressive.slowSpatial} />;
			})}
			{locked && (
				<m.line key={run} y1={0} y2={MIX_H} strokeWidth={1.5} className="stroke-foreground/70" initial={{ x: 0 }} animate={{ x: GRAPH_W + 2 }} transition={{ duration: 3.2, delay: 0.7, ease: "linear" }} />
			)}
		</GraphFrame>
	);
}

const LOUDNESS = [0.95, 0.5, 0.78, 0.36, 1, 0.6];
const TARGET = 0.56;
const LOUD_H = 84;

/** The mixer only turns loud songs down; quiet ones stay as they are. */
function NormalizationGraph() {
	const { step } = useLoopStep({ steps: 2, stepMs: 1600, holdMs: 2400 });
	const on = step === 1;
	const slot = GRAPH_W / LOUDNESS.length;
	const heightOf = (level: number) => level * (LOUD_H - 10);
	return (
		<GraphFrame height={LOUD_H} label="기준보다 큰 곡만 소리를 줄이고, 작은 곡은 그대로 둬요.">
			{LOUDNESS.map((level, i) => (
				<m.rect
					key={i}
					x={i * slot + slot / 2 - 11}
					y={LOUD_H - heightOf(level)}
					width={22}
					height={LOUD_H + 12}
					rx={6}
					className={cn("transition-colors duration-effects-default", on && level > TARGET ? "fill-primary-control" : "fill-muted-foreground")}
					initial={false}
					animate={{ y: on ? heightOf(Math.max(0, level - TARGET)) : 0 }}
					transition={M3_SPRING.expressive.slowSpatial}
				/>
			))}
			<line x1={6} x2={GRAPH_W - 6} y1={LOUD_H - heightOf(TARGET)} y2={LOUD_H - heightOf(TARGET)} className="stroke-foreground/70" strokeWidth={1.5} strokeDasharray="3 3" />
		</GraphFrame>
	);
}

const GRAPHS: Record<MixerInfoKind, React.ReactNode> = {
	crossfade: <CrossfadeGraph />,
	silenceSkip: <SilenceSkipGraph />,
	automix: <AutomixGraph />,
	normalization: <NormalizationGraph />,
};

export function MixerInfoTip({ kind }: { kind: MixerInfoKind }) {
	const copy = COPY[kind];
	return (
		<InfoTip title={copy.title} description={copy.description}>
			{GRAPHS[kind]}
		</InfoTip>
	);
}
