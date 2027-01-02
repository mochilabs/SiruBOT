"use client";

import type { TtsAnnounceModeSetting } from "@sirubot/utils/guildSettingsContract";
import { STARBOARD_THRESHOLD_DEFAULT } from "@sirubot/utils/starboard";
import { m } from "framer-motion";
import { Hash, Star, TriangleAlert, Volume2 } from "lucide-react";

import { M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

import { InfoTip, StepCaption, useLoopStep } from "./info-tip";

const WIDTH = 292;
const PAD = 8;
const ROW_H = 36;
const ROW_GAP = 5;
const ROW_W = WIDTH - PAD * 2;
const rowY = (index: number) => PAD + index * (ROW_H + ROW_GAP);
const stageHeight = (rows: number) => PAD * 2 + rows * ROW_H + (rows - 1) * ROW_GAP;

const MOVE = { ...M3_SPRING.expressive.slowSpatial, opacity: M3_SPRING.expressive.defaultEffects };

function Stage({ rows, label, children }: { rows: number; label: string; children: React.ReactNode }) {
	const height = stageHeight(rows);
	return (
		<svg viewBox={`0 0 ${WIDTH} ${height}`} className="block h-auto w-full" role="img" aria-label={label}>
			<rect width={WIDTH} height={height} rx={14} className="fill-surface-2" />
			{children}
		</svg>
	);
}

function ChannelRow({ index, name, voice = false, tone = "plain" }: { index: number; name: string; voice?: boolean; tone?: "plain" | "trap" | "caught" }) {
	const Icon = tone !== "plain" ? TriangleAlert : voice ? Volume2 : Hash;
	return (
		<g transform={`translate(${PAD} ${rowY(index)})`}>
			<rect width={ROW_W} height={ROW_H} rx={10} className={cn("transition-colors duration-effects-default", tone === "caught" ? "fill-accent" : "fill-surface-1")} />
			<Icon x={10} y={ROW_H / 2 - 7} size={14} className={tone === "plain" ? "text-muted-foreground" : "text-warning"} aria-hidden />
			<text x={30} y={ROW_H / 2 + 4.5} className="fill-foreground text-xs font-semibold">
				{name}
			</text>
		</g>
	);
}

function Person({ letter, className }: { letter: string; className: string }) {
	return (
		<>
			<circle r={10} className={className} />
			<text y={4} textAnchor="middle" className="fill-background text-2xs font-bold">
				{letter}
			</text>
		</>
	);
}

const TRAP_CAPTIONS = [
	"스팸 계정이 채널마다 글을 남겨요.",
	"스팸 계정이 채널마다 글을 남겨요.",
	"함정 채널에 쓰는 순간 걸려요.",
	"다른 채널에 쓴 글까지 지우고, 정해 둔 조치를 해요.",
];
const TRAP_CHANNELS = ["채팅", "음악", "함정 채널"];

function TrapAnimation() {
	const { step, run } = useLoopStep({ steps: 4, stepMs: 1100, holdMs: 2800, restStep: 2 });
	return (
		<>
			<Stage rows={3} label="스팸 계정이 채팅, 음악, 함정 채널에 차례로 글을 쓰고, 함정 채널에서 걸려 모든 글이 지워져요.">
				{TRAP_CHANNELS.map((name, index) => (
					<ChannelRow key={name} index={index} name={name} tone={index < 2 ? "plain" : step === 2 ? "caught" : "trap"} />
				))}
				{TRAP_CHANNELS.map(
					(name, index) =>
						index <= step && (
							<m.g
								key={`${run}-${name}`}
								initial={{ x: 148, y: rowY(index) + ROW_H / 2, opacity: 0 }}
								animate={{ x: 128, y: rowY(index) + ROW_H / 2, opacity: step === 3 ? 0 : 1 }}
								transition={MOVE}
							>
								<Person letter="!" className="fill-destructive" />
								<rect x={18} y={-3} width={index === 1 ? 84 : 108} height={6} rx={3} className="fill-destructive/40" />
							</m.g>
						),
				)}
			</Stage>
			<StepCaption>{TRAP_CAPTIONS[step]}</StepCaption>
		</>
	);
}

export function TrapInfoTip() {
	return (
		<InfoTip title="허니팟" description="사람은 쓸 일이 없는 채널을 하나 두면, 아무 데나 글을 쓰는 스팸 계정만 걸려요. 서버를 관리하는 멤버는 걸리지 않아요.">
			<TrapAnimation />
		</InfoTip>
	);
}

const ROOM_CAPTIONS = ["입장용 채널에 들어가면", "내 이름으로 된 방이 생기고 그리로 옮겨져요.", "친구도 들어올 수 있어요.", "모두 나가면", "방이 잠시 후 저절로 사라져요."];
const IN_LOBBY = { x: 210, y: rowY(0) + ROW_H / 2 };
const roomSeat = (seat: number) => ({ x: 210 + seat * 28, y: rowY(1) + ROW_H / 2 });

function TempVoiceAnimation() {
	const { step, run } = useLoopStep({ steps: 5, stepMs: 1300, holdMs: 1800, restStep: 2 });
	const roomOpen = step >= 1 && step <= 3;
	const gone = step >= 3;
	return (
		<>
			<Stage rows={2} label="A가 입장용 채널에 들어가면 A의 방이 생겨 옮겨지고, B도 들어온 뒤 모두 나가면 방이 사라져요.">
				<ChannelRow index={0} name="입장용 채널" voice />
				<m.g initial={false} animate={{ opacity: roomOpen ? 1 : 0, y: roomOpen ? 0 : -10 }} transition={MOVE}>
					<ChannelRow index={1} name="A의 방" voice />
				</m.g>
				<m.g key={`${run}-a`} initial={{ ...IN_LOBBY, x: IN_LOBBY.x + 30, opacity: 0 }} animate={{ ...(step === 0 ? IN_LOBBY : roomSeat(0)), opacity: gone ? 0 : 1 }} transition={MOVE}>
					<Person letter="A" className="fill-primary-control" />
				</m.g>
				{step >= 2 && (
					<m.g key={`${run}-b`} initial={{ ...roomSeat(2), opacity: 0 }} animate={{ ...roomSeat(1), opacity: gone ? 0 : 1 }} transition={MOVE}>
						<Person letter="B" className="fill-info" />
					</m.g>
				)}
			</Stage>
			<StepCaption>{ROOM_CAPTIONS[step]}</StepCaption>
		</>
	);
}

export function TempVoiceInfoTip() {
	return (
		<InfoTip title="임시 음성 채널" description="필요할 때만 생기는 음성 채널이에요. 채널을 미리 여러 개 만들어 두지 않아도 돼요.">
			<TempVoiceAnimation />
		</InfoTip>
	);
}

const STAR_LAST = STARBOARD_THRESHOLD_DEFAULT + 1;
const STAR_X = ROW_W - 44;

function StarboardAnimation() {
	const { step, run } = useLoopStep({ steps: STAR_LAST + 1, stepMs: 800, holdMs: 2600 });
	const stars = Math.min(step, STARBOARD_THRESHOLD_DEFAULT);
	const posted = step === STAR_LAST;
	const message = (
		<>
			<Person letter="A" className="fill-primary-control" />
			<rect x={18} y={-3} width={112} height={6} rx={3} className="fill-surface-3" />
		</>
	);
	return (
		<>
			<Stage rows={2} label={`메시지에 별이 ${STARBOARD_THRESHOLD_DEFAULT}개 달리면 스타보드 채널에도 올라가요.`}>
				<ChannelRow index={0} name="채팅" />
				<ChannelRow index={1} name="스타보드" />
				<g transform={`translate(104 ${rowY(0) + ROW_H / 2})`}>{message}</g>
				<g transform={`translate(${PAD + STAR_X} ${rowY(0) + ROW_H / 2})`}>
					<rect y={-10} width={38} height={20} rx={10} className={cn("transition-colors duration-effects-default", stars >= STARBOARD_THRESHOLD_DEFAULT ? "fill-accent" : "fill-surface-2")} />
					<Star x={6} y={-6} size={12} className="fill-warning text-warning" aria-hidden />
					<text x={27} y={4} textAnchor="middle" className="fill-foreground text-2xs font-bold tabular-nums">
						{stars}
					</text>
				</g>
				{posted && (
					<m.g key={run} initial={{ x: 104, y: rowY(0) + ROW_H / 2, opacity: 0 }} animate={{ x: 104, y: rowY(1) + ROW_H / 2, opacity: 1 }} transition={MOVE}>
						{message}
					</m.g>
				)}
			</Stage>
			<StepCaption>{posted ? "기준 수를 채워서 스타보드에 올라갔어요." : `별이 ${STARBOARD_THRESHOLD_DEFAULT}개 모이면 올라가요.`}</StepCaption>
		</>
	);
}

export function StarboardInfoTip() {
	return (
		<InfoTip title="스타보드" description="멤버들이 별을 많이 단 메시지를 한 채널에 모아요. 기준 수와 이모지는 바꿀 수 있어요.">
			<StarboardAnimation />
		</InfoTip>
	);
}

interface Clip {
	notice: 1 | 2 | 3;
	start: number;
	line?: number;
	dropped?: boolean;
}

// Three notices arrive at 0, 0.4 and 0.8 while each takes 1 unit to read.
const ANNOUNCE_LANES: readonly { mode: TtsAnnounceModeSetting; label: string; clips: readonly Clip[] }[] = [
	{ mode: "sequential", label: "순서대로", clips: [{ notice: 1, start: 0 }, { notice: 2, start: 1 }, { notice: 3, start: 2 }] },
	{ mode: "parallel", label: "겹쳐서", clips: [{ notice: 1, start: 0, line: 0 }, { notice: 2, start: 0.4, line: 1 }, { notice: 3, start: 0.8, line: 2 }] },
	{ mode: "interrupt", label: "최신 안내만", clips: [{ notice: 1, start: 0 }, { notice: 3, start: 1 }, { notice: 2, start: 2.15, dropped: true }] },
];
const NOTICE_CLASS = { 1: "fill-primary-control", 2: "fill-info", 3: "fill-warning" } as const;
const TIME_X = 78;
const UNIT = 66;

function AnnounceAnimation({ mode }: { mode: TtsAnnounceModeSetting }) {
	const height = stageHeight(ANNOUNCE_LANES.length);
	return (
		<div className="relative">
			<Stage rows={ANNOUNCE_LANES.length} label="안내 세 개가 연달아 들어왔을 때. 순서대로는 1, 2, 3을 차례로 읽고, 겹쳐서는 셋을 함께 읽고, 최신 안내만은 1 다음에 3을 읽고 2는 건너뛰어요.">
				{ANNOUNCE_LANES.map((lane, index) => (
					<g key={lane.mode} transform={`translate(${PAD} ${rowY(index)})`}>
						<rect width={ROW_W} height={ROW_H} rx={10} className={lane.mode === mode ? "fill-accent" : "fill-surface-1"} />
						<text x={9} y={ROW_H / 2 + 4} className={cn("text-2xs font-bold", lane.mode === mode ? "fill-accent-foreground" : "fill-muted-foreground")}>
							{lane.label}
						</text>
						{lane.clips.map(({ notice, start, line, dropped }) => {
							const thin = line !== undefined;
							const clipH = thin ? 8 : 18;
							const y = thin ? 4 + line * 10 : 9;
							const width = dropped ? 40 : UNIT - 2;
							return (
								<g key={notice} transform={`translate(${TIME_X - PAD + start * UNIT} ${y})`} className={dropped ? "opacity-50" : undefined}>
									<rect width={width} height={clipH} rx={thin ? 4 : 6} className={dropped ? "fill-none stroke-muted-foreground" : NOTICE_CLASS[notice]} strokeDasharray={dropped ? "3 3" : undefined} />
									{!thin && (
										<text x={width / 2} y={13} textAnchor="middle" className={cn("text-2xs font-bold", dropped ? "fill-muted-foreground line-through" : "fill-background")}>
											{notice}
										</text>
									)}
								</g>
							);
						})}
					</g>
				))}
				<m.line
					y1={PAD}
					y2={height - PAD}
					strokeWidth={1.5}
					className="stroke-foreground/70"
					initial={{ x: TIME_X }}
					animate={{ x: [TIME_X, WIDTH - PAD] }}
					transition={{ duration: 4.5, repeat: Infinity, ease: "linear" }}
				/>
			</Stage>
		</div>
	);
}

export function AnnounceInfoTip({ mode }: { mode: TtsAnnounceModeSetting }) {
	return (
		<InfoTip title="음성 안내 방식" description="안내를 읽는 중에 새 안내가 또 들어오면 어떻게 할지 정해요. 1, 2, 3이 연달아 들어온 모습이에요.">
			<AnnounceAnimation mode={mode} />
			<p className="mt-2 text-xs font-medium text-muted-foreground">최신 안내만은 읽던 안내를 끝내고, 기다리던 것 중 마지막 하나만 읽어요.</p>
		</InfoTip>
	);
}
