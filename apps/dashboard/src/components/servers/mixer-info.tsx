"use client";

import { m } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

import { InfoTip, StepCaption, useLoopStep } from "./info-tip";

const COPY = {
	silenceSkip: {
		title: "무음 스킵",
		description: "곡 끝에 길게 이어지는 무음 구간을 건너뛰고 다음 곡으로 넘어가요. 곡 사이의 빈 시간이 줄어들어요.",
		caption: "크로스페이드나 자동 믹스와 함께 쓰면 무음을 뺀 지점부터 겹쳐요.",
	},
	crossfade: {
		title: "크로스페이드",
		description: "현재 곡이 끝나기 전에 다음 곡을 겹쳐 재생해요. 두 곡의 볼륨이 서로 교차하며 이어져요.",
	},
	automix: {
		title: "자동 믹스",
		description: "두 곡을 미리 분석해서, 다음 곡의 빠르기를 지금 곡에 맞추고 박자가 겹치게 이어요.",
		caption: "빠르기가 많이 다르거나 박자를 찾기 어려운 곡은 보통 크로스페이드로 이어요.",
	},
	normalization: {
		title: "볼륨 정규화",
		description: "곡마다 다른 소리 크기를 비슷하게 맞춰요. 갑자기 큰 곡이 나와 놀라는 일이 줄어요.",
		caption: "소리가 작은 곡을 키우지는 않아요.",
	},
} as const satisfies Record<string, { title: string; description: string; caption?: string }>;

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

function GraphFrame({ children }: { children: React.ReactNode }) {
	return (
		<div className="relative overflow-hidden rounded-card bg-surface-1">
			<svg viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`} className="block h-auto w-full" aria-hidden>
				{children}
			</svg>
			<SweepLine />
		</div>
	);
}

function GraphLegend({ center, centerTone }: { center: string; centerTone?: boolean }) {
	return (
		<div className="mt-1.5 flex items-center justify-between text-xs font-bold text-muted-foreground">
			<span className="flex items-center gap-1">
				<i className="h-1.5 w-1.5 rounded-full bg-primary-control" aria-hidden />
				현재 곡
			</span>
			<span className={centerTone ? "text-primary-text" : undefined}>{center}</span>
			<span className="flex items-center gap-1">
				다음 곡
				<i className="h-1.5 w-1.5 rounded-full bg-dot-neutral" aria-hidden />
			</span>
		</div>
	);
}

function CrossfadeGraph() {
	const FADE_BARS = 9;
	const fadeStart = 12;
	const aEnv = (i: number) => (i < fadeStart ? 1 : Math.max(0, 1 - (i - fadeStart + 1) / FADE_BARS));
	const bEnv = (i: number) => (i < fadeStart ? 0 : Math.min(1, (i - fadeStart + 1) / FADE_BARS));

	return (
		<GraphFrame>
			<rect x={fadeStart * BAR_PITCH} y={0} width={FADE_BARS * BAR_PITCH} height={GRAPH_H} className="fill-accent/30" />
			<Bars from={0} to={fadeStart + FADE_BARS} envelope={aEnv} className="fill-primary-control" />
			<Bars from={fadeStart} to={BAR_COUNT - 1} envelope={bEnv} className="fill-muted-foreground" />
		</GraphFrame>
	);
}

function SilenceSkipGraph() {
	const seam = BAR_COUNT / 2;

	return (
		<GraphFrame>
			<Bars from={0} to={seam - 1} envelope={() => 1} className="fill-primary-control" />
			<Bars from={seam} to={BAR_COUNT - 1} envelope={() => 1} className="fill-muted-foreground" />
			<line x1={seam * BAR_PITCH - BAR_PITCH / 2} y1={4} x2={seam * BAR_PITCH - BAR_PITCH / 2} y2={GRAPH_H - 4} className="stroke-border-strong" strokeWidth={1.5} strokeDasharray="3 3" />
		</GraphFrame>
	);
}

const TRACK_ROW_H = 24;
const CURRENT_BEATS = 9;
const BEAT_GAP = GRAPH_W / CURRENT_BEATS;

/** Beat marks of two songs: first at their own tempo, then the next song follows the current one. */
function AutomixGraph() {
	const { step } = useLoopStep({ steps: 2, stepMs: 1800, holdMs: 2600 });
	const matched = step === 1;
	return (
		<>
			<div className="overflow-hidden rounded-card bg-surface-2">
				<svg viewBox={`0 0 ${GRAPH_W} ${TRACK_ROW_H * 2 + 12}`} className="block h-auto w-full" role="img" aria-label="다음 곡의 빠르기를 지금 곡에 맞춰 두 곡의 박자가 겹쳐요.">
					{Array.from({ length: CURRENT_BEATS }, (_, i) => {
						const x = (i + 0.5) * BEAT_GAP;
						return (
							<g key={i}>
								<m.rect x={x - 6} y={2} width={12} height={TRACK_ROW_H * 2 + 8} rx={6} className="fill-accent" initial={false} animate={{ opacity: matched ? 1 : 0 }} transition={M3_SPRING.expressive.slowEffects} />
								<rect x={x - 2.5} y={6} width={5} height={TRACK_ROW_H - 4} rx={2.5} className="fill-primary-control" />
								<m.rect y={TRACK_ROW_H + 10} width={5} height={TRACK_ROW_H - 4} rx={2.5} className="fill-muted-foreground" initial={false} animate={{ x: matched ? x - 2.5 : 4 + i * BEAT_GAP * 1.16 }} transition={M3_SPRING.expressive.slowSpatial} />
							</g>
						);
					})}
				</svg>
			</div>
			<GraphLegend center={matched ? "박자를 맞췄어요" : "빠르기가 달라요"} centerTone={matched} />
		</>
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
		<>
			<div className="overflow-hidden rounded-card bg-surface-2">
				<svg viewBox={`0 0 ${GRAPH_W} ${LOUD_H}`} className="block h-auto w-full" role="img" aria-label="기준보다 큰 곡만 소리를 줄이고, 작은 곡은 그대로 둬요.">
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
				</svg>
			</div>
			<StepCaption>{on ? "점선보다 큰 곡만 줄였어요." : "곡마다 소리 크기가 달라요."}</StepCaption>
		</>
	);
}

const GRAPHS: Record<MixerInfoKind, React.ReactNode> = {
	crossfade: (
		<>
			<CrossfadeGraph />
			<GraphLegend center="겹치는 구간" centerTone />
		</>
	),
	silenceSkip: (
		<>
			<SilenceSkipGraph />
			<GraphLegend center="공백 0초" />
		</>
	),
	automix: <AutomixGraph />,
	normalization: <NormalizationGraph />,
};

export function MixerInfoTip({ kind }: { kind: MixerInfoKind }) {
	const copy = COPY[kind];
	return (
		<InfoTip title={copy.title} description={copy.description}>
			{GRAPHS[kind]}
			{"caption" in copy && <p className="mt-1.5 text-xs font-medium text-muted-foreground">{copy.caption}</p>}
		</InfoTip>
	);
}
