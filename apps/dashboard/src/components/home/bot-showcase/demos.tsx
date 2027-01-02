"use client";

import { AnimatePresence, m } from "framer-motion";
import { Check, Dice1, Dice2, Dice3, Dice4, Dice5, Dice6, PartyPopper } from "lucide-react";

import { ENTER, FADE, POP, SPATIAL } from "@/components/home/bot-showcase/motion";
import { RollingCount } from "@/components/home/bot-showcase/rolling-count";
import { cn } from "@/lib/utils";

const ROLES = ["게이머", "음악 감상", "그림", "공지 알림"] as const;

export function RolesDemo({ step }: { step: number }) {
	const picked = step % (ROLES.length + 2);
	const count = Math.min(picked, ROLES.length);
	return (
		<div className="flex flex-col gap-3">
			<p className="text-xs font-medium text-muted-foreground">원하는 역할을 눌러 받아 가세요</p>
			<div className="flex flex-wrap gap-2">
				{ROLES.map((role, index) => {
					const on = index < count;
					return (
						<m.span
							key={role}
							layout
							transition={POP}
							className={cn(
								"flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-control",
								on ? "bg-accent text-accent-foreground" : "bg-surface-3 text-muted-foreground",
							)}
						>
							<AnimatePresence initial={false}>
								{on && (
									<m.span
										initial={{ width: 0, opacity: 0 }}
										animate={{ width: "auto", opacity: 1 }}
										exit={{ width: 0, opacity: 0 }}
										transition={{ width: SPATIAL, opacity: FADE }}
										className="overflow-hidden"
									>
										<Check size={12} strokeWidth={3} />
									</m.span>
								)}
							</AnimatePresence>
							{role}
						</m.span>
					);
				})}
			</div>
			<p className="flex items-baseline gap-1 text-xs font-medium text-muted-foreground">
				역할
				<RollingCount count={count} className="h-4 min-w-2 font-bold text-foreground" />
				개를 받았어요
			</p>
		</div>
	);
}

const GIVEAWAY_PHASES = 6;

export function GiveawayDemo({ step }: { step: number }) {
	const phase = step % GIVEAWAY_PHASES;
	const drawn = phase === GIVEAWAY_PHASES - 1;
	const entrants = 18 + Math.min(phase, GIVEAWAY_PHASES - 2) * 9;
	return (
		<div className="flex flex-col items-center gap-3 text-center">
			<span className="flex items-baseline gap-1 text-xs font-medium text-muted-foreground">
				<RollingCount count={entrants} className="h-8 min-w-10 font-title text-3xl font-bold leading-none text-foreground" />명 참여
			</span>
			<div className="flex h-7 items-center">
				<AnimatePresence mode="wait" initial={false}>
					{drawn ? (
						<m.span
							key="winner"
							initial={{ opacity: 0, scale: 0.8 }}
							animate={{ opacity: 1, scale: 1 }}
							exit={{ opacity: 0, scale: 0.9 }}
							transition={ENTER}
							className="flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground"
						>
							<PartyPopper size={13} />
							하늘 님 당첨!
						</m.span>
					) : (
						<m.span key="countdown" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={FADE} className="text-xs font-medium tabular-nums text-muted-foreground">
							마감까지 {GIVEAWAY_PHASES - 1 - phase}초
						</m.span>
					)}
				</AnimatePresence>
			</div>
		</div>
	);
}

const DICE_FACES = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6] as const;
const DICE_ROLLS = [4, 2, 6, 1, 5, 3] as const;

export function DiceDemo({ step }: { step: number }) {
	const roll = DICE_ROLLS[step % DICE_ROLLS.length];
	const DiceFace = DICE_FACES[roll - 1];
	return (
		<div className="flex flex-col items-center gap-3">
			<AnimatePresence mode="popLayout" initial={false}>
				<m.span
					key={step}
					initial={{ rotate: -90, scale: 0.6, opacity: 0 }}
					animate={{ rotate: 0, scale: 1, opacity: 1 }}
					exit={{ rotate: 90, scale: 0.6, opacity: 0 }}
					transition={{ rotate: SPATIAL, scale: POP, opacity: FADE }}
					className="text-foreground"
				>
					<DiceFace size={48} strokeWidth={1.5} />
				</m.span>
			</AnimatePresence>
			<span className="flex items-baseline gap-1 text-xs font-medium text-muted-foreground">
				주사위를 굴려서
				<RollingCount count={roll} className="h-4 min-w-2 font-bold text-foreground" />이 나왔어요
			</span>
		</div>
	);
}
