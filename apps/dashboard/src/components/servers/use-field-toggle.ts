"use client";

import { useRef } from "react";

import { type InstantToggleBinding, useInstantToggle } from "./instant-switch";

interface FieldToggleOptions<F extends object> {
	key: string;
	label: string;
	onCopy: string;
	offCopy: string;
	checked: boolean;
	locked?: boolean;
	current: F;
	fields: (value: boolean) => F;
	commit: (fields: F) => void;
	save: (fields: F) => Promise<unknown>;
	missing?: () => string | null;
	onMissing?: (reason: string) => void;
}

/** Switch that writes `fields(next)` at once; a failed write restores the `current` snapshot taken when it was flipped. */
export function useFieldToggle<F extends object>({ key, label, onCopy, offCopy, checked, locked, current, fields, commit, save, missing, onMissing }: FieldToggleOptions<F>): InstantToggleBinding {
	const snapshot = useRef<F | null>(null);

	return useInstantToggle({
		key,
		label,
		checked,
		locked,
		onCopy,
		offCopy,
		missing,
		onMissing,
		onOptimistic: (next) => {
			snapshot.current = current;
			commit(fields(next));
		},
		write: (next) => save(fields(next)),
		onRollback: () => {
			if (snapshot.current) commit(snapshot.current);
		},
	});
}
