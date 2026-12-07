"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { Switch } from "@/components/ui/switch";
import { notifyApiError, notifySaved, notifyUndoable } from "@/lib/notify";
import { cn } from "@/lib/utils";

import { getInstantSavesInFlight, trackInstantSave, useInstantSavesInFlight } from "./settings-shared";

export interface InstantToggleSpec<R = unknown> {
	key: string;
	label: string;
	checked: boolean;
	onCopy: string;
	offCopy: string;
	locked?: boolean;
	missing?: () => string | null;
	onMissing?: (reason: string) => void;
	onOptimistic: (next: boolean, undo: boolean) => void;
	write: (next: boolean) => Promise<R>;
	onCommitted?: (next: boolean, result: R) => void;
	onRollback: (previous: boolean) => void;
	onSettled?: () => void;
	onError?: (error: unknown) => void;
}

export interface InstantToggleBinding {
	checked: boolean;
	pending: boolean;
	locked: boolean;
	onToggle: (next: boolean) => void;
}

interface ToggleContext<R> {
	specRef: RefObject<InstantToggleSpec<R>>;
	pendingRef: RefObject<boolean>;
	setPending: (pending: boolean) => void;
}

function startToggle<R>(context: ToggleContext<R>, next: boolean, undo: boolean): void {
	const spec = context.specRef.current;
	if (context.pendingRef.current || spec.locked || getInstantSavesInFlight() > 0) return;
	if (!undo && next) {
		const reason = spec.missing?.() ?? null;
		if (reason) {
			spec.onMissing?.(reason);
			return;
		}
	}
	context.pendingRef.current = true;
	context.setPending(true);
	spec.onOptimistic(next, undo);
	const request = trackInstantSave((async () => spec.write(next))());
	void request
		.then(
			(result) => {
				spec.onCommitted?.(next, result);
				spec.onSettled?.();
				if (undo) notifySaved("되돌렸어요.", null);
				else notifyUndoable(spec.key, next ? spec.onCopy : spec.offCopy, () => startToggle(context, !next, true));
			},
			(error: unknown) => {
				spec.onRollback(!next);
				spec.onSettled?.();
				spec.onError?.(error);
				notifyApiError(error, `${spec.label} 상태를 바꾸지 못했어요.`);
			},
		)
		.finally(() => {
			context.pendingRef.current = false;
			context.setPending(false);
		});
}

export function useInstantToggle<R>(spec: InstantToggleSpec<R>): InstantToggleBinding {
	const [pending, setPending] = useState(false);
	const pendingRef = useRef(false);
	const specRef = useRef(spec);
	useEffect(() => {
		specRef.current = spec;
	});

	const onToggle = (next: boolean) => startToggle({ specRef, pendingRef, setPending }, next, false);

	return { checked: spec.checked, pending, locked: Boolean(spec.locked), onToggle };
}

export function InstantSwitch({ binding, "aria-label": ariaLabel, size, className }: { binding: InstantToggleBinding; "aria-label": string; size?: "sm" | "md"; className?: string }) {
	const instantSaving = useInstantSavesInFlight() > 0;
	return (
		<Switch
			aria-label={ariaLabel}
			aria-busy={binding.pending || undefined}
			size={size}
			checked={binding.checked}
			onChange={binding.onToggle}
			disabled={binding.pending || binding.locked || instantSaving}
			className={cn(binding.pending && "disabled:opacity-70", className)}
		/>
	);
}
