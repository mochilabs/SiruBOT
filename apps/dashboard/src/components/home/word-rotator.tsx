"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";

import { motionSlow } from "@/components/motion/durations";

const ROTATE_INTERVAL_MS = 2600;

export function WordRotator({ words, running = true }: { words: readonly string[]; running?: boolean }) {
	const reduceMotion = useReducedMotion();
	const [index, setIndex] = useState(0);
	const longest = words.reduce((a, b) => (a.length >= b.length ? a : b));

	useEffect(() => {
		if (!running || reduceMotion) return undefined;
		const timer = setInterval(() => setIndex((current) => (current + 1) % words.length), ROTATE_INTERVAL_MS);
		return () => clearInterval(timer);
	}, [running, reduceMotion, words.length]);

	return (
		<>
			<span className="sr-only">{words[0]}</span>
			<span aria-hidden className="relative -mb-[0.12em] inline-block overflow-hidden whitespace-pre pb-[0.12em] align-bottom">
				<span className="invisible">{longest}</span>
				<AnimatePresence initial={false}>
					<m.span
						key={words[index]}
						className="absolute inset-0"
						initial={{ y: "110%", opacity: 0 }}
						animate={{ y: "0%", opacity: 1 }}
						exit={{ y: "-110%", opacity: 0 }}
						transition={{ duration: motionSlow, ease: [0.23, 1, 0.32, 1] }}
					>
						{words[index]}
					</m.span>
				</AnimatePresence>
			</span>
		</>
	);
}
