"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import { Pause, Play } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Curve = (u: number) => number;

const smooth: Curve = (u) => u * u * (3 - 2 * u);
const swap: Curve = (u) => 0.55 * smooth(u) + (u >= 0.5 ? 0.45 : 0);
const echoOut: Curve = (u) => (u < 0.35 ? 1 : Math.floor((u - 0.35) / 0.11) % 2 === 0 ? 0.6 ** (1 + Math.floor((u - 0.35) / 0.22)) : 0.04);
const lowpassOut: Curve = (u) => 1 - Math.sqrt(smooth(u));
const cutIn: Curve = (u) => (u >= 0.5 ? 1 : 0);
// 곡 A 끝의 무음(아주 작은 소리)을 감지하면 기다리지 않고 곡 B를 바로 시작해요.
const SILENCE_AT = 0.2;
const silenceOut: Curve = (u) => (u < SILENCE_AT ? 1 : 0.04);
const silenceIn: Curve = (u) => smooth(Math.min(1, Math.max(0, (u - SILENCE_AT - 0.04) / 0.12)));

// lavalink_mixer 오토믹스가 곡 쌍마다 고르는 볼륨·EQ·필터·효과 조합의 예시예요.
const RECIPES = [
	{ name: "크로스페이드", bpm: "120 → 120 BPM", in: smooth, out: (u: number) => 1 - smooth(u), axes: ["스무스 크로스페이드", "3밴드 페이드", "없음", "없음"] },
	{ name: "센터 베이스 스왑", bpm: "124 → 128 BPM 맞춤", in: swap, out: (u: number) => 1 - swap(u), axes: ["오버랩", "센터 베이스 스왑", "하이패스 인", "없음"] },
	{ name: "갭리스", bpm: "곡 사이 공백 0초", in: cutIn, out: (u: number) => 1 - cutIn(u), axes: ["바로 이어 붙이기", "없음", "없음", "없음"] },
	{ name: "에코 아웃", bpm: "98 → 102 BPM 맞춤", in: smooth, out: echoOut, axes: ["페이드 인 컷 아웃", "퀵 베이스 컷", "없음", "에코 1/2박"] },
	{ name: "무음 건너뛰기", bpm: "끝 무음 4초 감지 · 건너뜀", in: silenceIn, out: silenceOut, axes: ["무음 감지 후 시작", "없음", "없음", "없음"] },
	{ name: "로우패스 아웃", bpm: "110 → 108 BPM 맞춤", in: smooth, out: lowpassOut, axes: ["페이드 인 페이드 아웃", "엔드 베이스 스왑", "로우패스 아웃", "리버브"] },
] as const;

const AXIS_LABELS = ["볼륨", "EQ", "필터", "효과"] as const;

// 곡은 GAP마다 바뀌고, 전환 레시피 전체가 한 바퀴를 이뤄요. 보이는 폭(VIEW)만큼 더 그려서 끊김 없이 반복해요.
const GAP = 100;
const LOOP = GAP * RECIPES.length;
const VIEW = 200;
const WIDTH = VIEW + LOOP;
const WINDOW = 44;
const LOOP_MS = 6_000 * RECIPES.length;

// 박자 간격(곡 A가 더 빨라요). 전환 구간(SYNC)에서는 들어오는 곡이 나가는 곡의 박자에 맞춰져요.
const NATIVE = [4.2, 5] as const;
const SYNC = 26;

function gain(x: number, track: 0 | 1) {
	const k = Math.round(x / GAP);
	const recipe = RECIPES[((k % RECIPES.length) + RECIPES.length) % RECIPES.length];
	const u = Math.min(1, Math.max(0, (x - k * GAP + WINDOW / 2) / WINDOW));
	const incoming = k % 2 === 0 ? 0 : 1;
	return track === incoming ? recipe.in(u) : recipe.out(u);
}

const syncSpacing = (k: number) => NATIVE[k % 2 === 0 ? 1 : 0];

function beatGrid(track: 0 | 1) {
	const beats: { x: number; down: boolean }[] = [];
	for (let k = 0; k * GAP <= WIDTH; k++) {
		const spacing = syncSpacing(k);
		const half = Math.floor(SYNC / spacing);
		for (let j = -half; j <= half; j++) beats.push({ x: k * GAP + j * spacing, down: ((j % 4) + 4) % 4 === 0 });
		const nextHalf = Math.floor(SYNC / syncSpacing(k + 1)) * syncSpacing(k + 1);
		const from = k * GAP + half * spacing;
		const length = (k + 1) * GAP - nextHalf - from;
		const count = Math.max(1, Math.round(length / NATIVE[track]));
		for (let i = 1; i < count; i++) beats.push({ x: from + (i * length) / count, down: (half + i) % 4 === 0 });
	}
	return beats.filter((beat) => beat.x >= 0 && beat.x <= WIDTH).sort((a, b) => a.x - b.x);
}

const SYNC_BANDS = Array.from({ length: WIDTH / GAP + 1 }, (_, k) => k * GAP - SYNC);

const fixed = (value: number) => value.toFixed(2);

const DECKS = ([0, 1] as const).map((track) => {
	const beats = beatGrid(track);
	return {
		label: track === 0 ? "곡 A" : "곡 B",
		tone: track === 0 ? "fill-primary-control" : "fill-border-strong",
		grid: beats.map((beat) => ({ x: fixed(beat.x), down: beat.down })),
		bars: beats.flatMap((beat, index) => {
			const next = beats[index + 1]?.x ?? beat.x + NATIVE[track];
			const kick = Math.max(4, (beat.down ? 86 : 58 + 18 * Math.abs(Math.sin(index * 1.7))) * gain(beat.x, track));
			const off = (beat.x + next) / 2;
			const hat = Math.max(4, (26 + 16 * Math.abs(Math.cos(index * 0.9))) * gain(off, track));
			return [
				{ x: fixed(beat.x - 0.7), y: fixed(52 - kick / 2), height: fixed(kick) },
				{ x: fixed(off - 0.5), y: fixed(52 - hat / 2), height: fixed(hat) },
			];
		}),
		curve: Array.from({ length: WIDTH + 1 }, (_, x) => `${x ? "L" : "M"}${x} ${(96 - gain(x, track) * 88).toFixed(1)}`).join(" "),
	};
});

export function AutomixStage() {
	const { ref, inView } = useInView({ threshold: 0.2 });
	const [paused, setPaused] = useState(false);
	const [current, setCurrent] = useState(1);
	const svgRef = useRef<SVGSVGElement>(null);
	const recipe = RECIPES[current];
	const running = inView && !paused;

	useEffect(() => {
		if (!running) return undefined;
		const timer = setInterval(() => {
			const time = Number(svgRef.current?.getAnimations()[0]?.currentTime ?? 0);
			const playhead = VIEW / 2 + ((time % LOOP_MS) / LOOP_MS) * LOOP;
			setCurrent(Math.round(playhead / GAP) % RECIPES.length);
		}, 200);
		return () => clearInterval(timer);
	}, [running]);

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

			<div className="mb-8 pr-12" aria-live="polite">
				<p className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
					오토믹스
					<Badge variant="primary" size="sm">
						베타
					</Badge>
				</p>
				<p className="text-2xl font-extrabold leading-snug tracking-tight text-foreground sm:text-3xl">{recipe.name}</p>
				<p className="mt-1 text-sm font-semibold tabular-nums text-primary-text">{recipe.bpm}</p>
			</div>

			<div className="space-y-3">
				{DECKS.map((deck, index) => (
					<div key={deck.label} className="flex items-center gap-4">
						<span className="w-14 shrink-0 text-xs font-semibold text-muted-foreground">{deck.label}</span>
						<div aria-hidden className="relative h-16 min-w-0 flex-1 sm:h-20">
							<div className="h-full overflow-hidden">
								<svg
									ref={index === 0 ? svgRef : undefined}
									className="automix-scroll h-full"
									style={{ width: `${(WIDTH / VIEW) * 100}%`, animationPlayState: running ? "running" : "paused", "--automix-duration": `${LOOP_MS}ms`, "--automix-shift": `${(-(LOOP / WIDTH) * 100).toFixed(4)}%` } as CSSProperties}
									viewBox={`0 0 ${WIDTH} 100`}
									preserveAspectRatio="none"
								>
									{SYNC_BANDS.map((x) => (
										<rect key={x} x={x} y={0} width={SYNC * 2} height={100} className="fill-foreground/5" />
									))}
									<g className="stroke-foreground/30">
										{deck.grid.map((beat) => (
											<line key={beat.x} x1={beat.x} x2={beat.x} y1={0} y2={beat.down ? 100 : 8} strokeWidth={1} vectorEffect="non-scaling-stroke" />
										))}
									</g>
									<g className={deck.tone}>
										{deck.bars.map((bar) => (
											<rect key={bar.x} x={bar.x} y={bar.y} width={1.2} height={bar.height} rx={0.6} />
										))}
									</g>
									<path d={deck.curve} fill="none" className="stroke-foreground/60" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
								</svg>
							</div>
							<span className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-foreground" />
						</div>
					</div>
				))}
			</div>

			<dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border-subtle pt-5 sm:grid-cols-4">
				{AXIS_LABELS.map((label, index) => (
					<div key={label} className="min-w-0">
						<dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
						<dd className="mt-1 break-keep text-sm font-bold text-foreground">{recipe.axes[index]}</dd>
					</div>
				))}
			</dl>
		</div>
	);
}
