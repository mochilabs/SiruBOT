"use client";

import { useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import { animate, m, useReducedMotion } from "framer-motion";
import { Check, CloudSun, Hash, RotateCcw } from "lucide-react";

import { SiruIcon } from "@/components/home/siru-icon";
import { motionBase } from "@/components/motion/durations";
import { M3_EASE } from "@/components/motion/tokens";
import type { SiruIconName } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

const RPS_MOVES = ["가위", "바위", "보"] as const;
type RpsMove = (typeof RPS_MOVES)[number];

const WEATHER_CITIES = [
	{ city: "서울", temp: "18°C", summary: "맑음 · 강수 10%" },
	{ city: "부산", temp: "20°C", summary: "구름 조금 · 바람 약함" },
	{ city: "제주", temp: "21°C", summary: "산들바람 · 시야 맑음" },
] as const;

function CountUp({ to, active }: { to: number; active: boolean }) {
	const shouldReduce = useReducedMotion();
	const [value, setValue] = useState(shouldReduce ? to : 0);
	useEffect(() => {
		if (!active) return undefined;
		if (shouldReduce) {
			setValue(to);
			return undefined;
		}
		const controls = animate(0, to, { duration: 0.8, ease: M3_EASE.effectsSlow, onUpdate: (latest) => setValue(Math.round(latest)) });
		return () => controls.stop();
	}, [active, to, shouldReduce]);
	return <span className="tabular-nums">{value}</span>;
}

function Tile({
	command,
	icon,
	iconNode,
	children,
}: {
	command: string;
	icon?: SiruIconName;
	iconNode?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<m.li
			variants={{ hidden: { opacity: 0, y: 8 }, visible: { opacity: 1, y: 0, transition: { duration: motionBase, ease: M3_EASE.effectsDefault } } }}
			className="flex flex-col justify-between gap-2.5 rounded-control bg-discord-bg p-3.5"
		>
			<div className="flex items-center justify-between gap-2 text-xs">
				<span className="rounded-sm bg-discord-embed px-1.5 py-0.5 font-semibold text-discord-light">{command}</span>
				{icon ? <SiruIcon name={icon} size={14} /> : iconNode}
			</div>
			<div className="text-sm leading-relaxed text-discord-text">{children}</div>
		</m.li>
	);
}

function judgeRps(user: RpsMove, bot: RpsMove) {
	if (user === bot) return "비겼어요";
	if ((user === "가위" && bot === "보") || (user === "바위" && bot === "가위") || (user === "보" && bot === "바위")) {
		return "이겼어요!";
	}
	return "졌어요";
}

export function GamesLifePreview() {
	const { ref, inView } = useInView({ triggerOnce: true, threshold: 0.2 });
	const shouldReduce = useReducedMotion();

	const [checkedIn, setCheckedIn] = useState(false);
	const [dice, setDice] = useState<[number, number]>([3, 5]);
	const [rollCount, setRollCount] = useState(0);
	const [rpsState, setRpsState] = useState<{ user: RpsMove; bot: RpsMove }>({ user: "가위", bot: "보" });
	const [cityIndex, setCityIndex] = useState(0);

	const streak = checkedIn ? 8 : 7;
	const rpsResult = judgeRps(rpsState.user, rpsState.bot);
	const weather = WEATHER_CITIES[cityIndex];

	const rollDice = () => {
		const d1 = Math.floor(Math.random() * 6) + 1;
		const d2 = Math.floor(Math.random() * 6) + 1;
		setDice([d1, d2]);
		setRollCount((n) => n + 1);
	};

	const playRps = (user: RpsMove) => {
		const bot = RPS_MOVES[Math.floor(Math.random() * RPS_MOVES.length)];
		setRpsState({ user, bot });
	};

	return (
		<div ref={ref} className="overflow-hidden rounded-card bg-discord-embed ring-1 ring-border-subtle">
			<div className="flex items-center gap-1.5 border-b border-discord-btn-active px-4 py-2.5">
				<Hash size={14} className="text-discord-text-muted" aria-hidden />
				<span className="text-xs font-semibold text-discord-text">수다방</span>
				<span className="ml-auto text-2xs text-discord-text-muted">직접 눌러 체험해 보세요</span>
			</div>
			<m.ul
				className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2"
				variants={{ hidden: {}, visible: { transition: { staggerChildren: shouldReduce ? 0 : 0.05 } } }}
				initial={shouldReduce ? false : "hidden"}
				animate={shouldReduce || inView ? "visible" : "hidden"}
			>
				<Tile command="/출석" icon="calendar">
					<div className="flex items-center justify-between gap-2">
						<div>
							<strong className="font-semibold">서름</strong> 님,{" "}
							<strong className="font-semibold">
								<CountUp to={streak} active={inView} />일 연속
							</strong>
							<span className="mt-0.5 block text-2xs text-discord-text-muted">
								{checkedIn ? "오늘 출석 완료 (+100P)" : "오늘 출석을 아직 안 했어요"}
							</span>
						</div>
						<button
							type="button"
							aria-pressed={checkedIn}
							onClick={() => setCheckedIn((prev) => !prev)}
							className={cn(
								"inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-control-inner px-2.5 py-1 text-2xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
								checkedIn
									? "bg-primary-control text-primary-control-text"
									: "bg-discord-btn-active text-discord-text hover:bg-discord-btn-hover",
							)}
						>
							{checkedIn && <Check size={11} aria-hidden />}
							{checkedIn ? "완료" : "출석하기"}
						</button>
					</div>
				</Tile>

				<Tile command="/주사위 개수:2" icon="dice">
					<div className="flex items-center justify-between gap-2">
						<div>
							<span key={rollCount} className="text-base font-extrabold tabular-nums">
								{dice[0]} + {dice[1]} = {dice[0] + dice[1]}
							</span>
							<span className="mt-0.5 block text-2xs text-discord-text-muted">2d6 굴림 결과</span>
						</div>
						<button
							type="button"
							onClick={rollDice}
							className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-control-inner bg-discord-btn-active px-2.5 py-1 text-2xs font-bold text-discord-text transition-colors duration-fast hover:bg-discord-btn-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] max-sm:min-h-11"
						>
							<RotateCcw size={11} aria-hidden />
							다시 굴리기
						</button>
					</div>
				</Tile>

				<Tile command="/가위바위보" icon="party">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<span className="block text-xs">
								<strong className="font-semibold">서름</strong> {rpsState.user} ·{" "}
								<strong className="font-semibold">시루</strong> {rpsState.bot}
							</span>
							<strong className="mt-0.5 block text-xs font-bold text-discord-light">{rpsResult}</strong>
						</div>
						<div className="flex items-center gap-1">
							{RPS_MOVES.map((move) => (
								<button
									key={move}
									type="button"
									aria-pressed={rpsState.user === move}
									onClick={() => playRps(move)}
									className={cn(
										"min-h-8 cursor-pointer rounded-control-inner px-2 py-1 text-2xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11",
										rpsState.user === move
											? "bg-primary-control text-primary-control-text"
											: "bg-discord-btn-active text-discord-text hover:bg-discord-btn-hover",
									)}
								>
									{move}
								</button>
							))}
						</div>
					</div>
				</Tile>

				<Tile command="/날씨" iconNode={<CloudSun size={14} className="text-primary-text" aria-hidden />}>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<span className="block text-sm font-extrabold tabular-nums">
								{weather.city} {weather.temp}
							</span>
							<span className="mt-0.5 block text-2xs text-discord-text-muted">{weather.summary}</span>
						</div>
						<div className="flex items-center gap-1">
							{WEATHER_CITIES.map((item, idx) => (
								<button
									key={item.city}
									type="button"
									aria-pressed={cityIndex === idx}
									onClick={() => setCityIndex(idx)}
									className={cn(
										"min-h-8 cursor-pointer rounded-control-inner px-2 py-1 text-2xs font-bold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11",
										cityIndex === idx
											? "bg-primary-control text-primary-control-text"
											: "bg-discord-btn-active text-discord-text hover:bg-discord-btn-hover",
									)}
								>
									{item.city}
								</button>
							))}
						</div>
					</div>
				</Tile>
			</m.ul>
		</div>
	);
}
