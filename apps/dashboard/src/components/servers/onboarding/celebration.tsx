"use client";

import { m, useReducedMotion } from "framer-motion";
import { PartyPopper } from "lucide-react";

import { cn } from "@/lib/utils";

const PIECE_COLORS = ["bg-primary-control", "bg-success", "bg-info", "bg-warning", "bg-accent-foreground"];
const PIECE_COUNT = 28;
const BURST_SECONDS = 1.5;

// Fixed spread instead of Math.random so every render (and the server) draws the same burst.
const PIECES = Array.from({ length: PIECE_COUNT }, (_, index) => {
	const angle = ((-160 + ((index * 47) % 140)) * Math.PI) / 180;
	const distance = 60 + ((index * 29) % 70);
	return {
		x: Math.cos(angle) * distance,
		peak: Math.sin(angle) * distance,
		fall: 80 + ((index * 17) % 70),
		rotate: ((index * 73) % 360) - 180,
		color: PIECE_COLORS[index % PIECE_COLORS.length],
		round: index % 3 === 0,
		delay: (index % 4) * 0.03,
	};
});

const TADA_SCALE = [1, 0.9, 0.9, 1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 1];
const TADA_ROTATE = [0, -4, -4, 4, -4, 4, -4, 4, -4, 0];

/** Party popper that does a "tada" wobble and throws confetti once when it mounts. */
export function Celebration() {
	const reduce = useReducedMotion();

	return (
		<span className="relative flex size-12 items-center justify-center">
			{!reduce && (
				<span aria-hidden className="pointer-events-none absolute top-1/2 left-1/2">
					{PIECES.map((piece, index) => (
						<m.span
							key={index}
							className={cn("absolute -top-1 -left-1 h-2.5 w-1.5", piece.round ? "size-2 rounded-full" : "rounded-[1px]", piece.color)}
							initial={{ x: 0, y: 0, rotate: 0, opacity: 0 }}
							animate={{
								x: [0, piece.x, piece.x * 1.25],
								y: [0, piece.peak, piece.peak + piece.fall],
								rotate: [0, piece.rotate, piece.rotate * 2],
								opacity: [1, 1, 0],
							}}
							transition={{ duration: BURST_SECONDS, delay: piece.delay, times: [0, 0.35, 1], ease: ["easeOut", "easeIn"] }}
						/>
					))}
				</span>
			)}
			<m.span
				aria-hidden
				className="flex size-12 items-center justify-center rounded-control bg-surface-3 text-primary-text"
				initial={false}
				animate={reduce ? undefined : { scale: TADA_SCALE, rotate: TADA_ROTATE }}
				transition={{ duration: 0.9, ease: "easeInOut" }}
			>
				<PartyPopper size={24} />
			</m.span>
		</span>
	);
}
