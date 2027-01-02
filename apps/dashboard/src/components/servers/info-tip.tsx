"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { useReducedMotion } from "framer-motion";
import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";

/** The (i) button beside a setting. `children` mounts when it opens, so an animation inside starts from its first step. */
export function InfoTip({ title, description, children }: { title: string; description: string; children: ReactNode }) {
	return (
		<Popover.Root>
			<Popover.Trigger
				render={
					<Button
						variant="ghost"
						size="icon-xs"
						className="align-middle text-muted-foreground hover:text-foreground pointer-coarse:size-11"
						icon={<Info size={14} aria-hidden />}
						aria-label={`${title} 설명 보기`}
					/>
				}
			/>
			<Popover.Portal>
				<Popover.Positioner sideOffset={8} align="start" collisionPadding={8} className="isolate z-(--z-popover-high) outline-none">
					<Popover.Popup className="pop-in w-80 max-w-[calc(100vw-1rem)] origin-(--transform-origin) rounded-menu border-0 bg-popover p-3.5 text-popover-foreground shadow-2xl outline-none">
						<Popover.Title className="text-sm font-bold text-foreground">{title}</Popover.Title>
						<Popover.Description className="mt-1 mb-2.5 text-xs font-medium leading-relaxed text-muted-foreground">{description}</Popover.Description>
						{children}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

interface LoopOptions {
	steps: number;
	stepMs: number;
	/** How long the last step stays before it starts over. */
	holdMs: number;
	/** The one step people who turned motion off see. Defaults to the last. */
	restStep?: number;
}

/** Walks through the steps over and over. `run` changes on every restart, for keys of what should enter again. */
export function useLoopStep({ steps, stepMs, holdMs, restStep = steps - 1 }: LoopOptions): { step: number; run: number } {
	const reduce = useReducedMotion();
	const [{ step, run }, setPosition] = useState({ step: 0, run: 0 });

	useEffect(() => {
		if (reduce) return;
		const last = step === steps - 1;
		const timer = setTimeout(() => setPosition(last ? { step: 0, run: run + 1 } : { step: step + 1, run }), last ? holdMs : stepMs);
		return () => clearTimeout(timer);
	}, [reduce, step, run, steps, stepMs, holdMs]);

	return reduce ? { step: restStep, run: 0 } : { step, run };
}

/** One line under the picture that changes with the step. Its height is fixed so the popover never jumps. */
export function StepCaption({ children }: { children: ReactNode }) {
	return <p className="mt-2 flex min-h-9 items-center justify-center text-center text-xs font-semibold text-balance text-foreground">{children}</p>;
}
