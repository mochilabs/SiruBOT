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
	baseline: F;
	fields: (value: boolean) => F;
	commit: (fields: F) => void;
	restore: (formFields: F, baselineFields: F) => void;
	save: (fields: F) => Promise<unknown>;
	/** Rebuilds the value to save on undo when the fields can also change elsewhere; by default undo restores the old fields. */
	undo?: (current: F, previous: F) => F;
	missing?: () => string | null;
	onMissing?: (reason: string) => void;
}

/** Switch that writes `fields(next)` at once; rollback restores draft and baseline independently and undo restores the prior mode. */
export function useFieldToggle<F extends object>({ key, label, onCopy, offCopy, checked, locked, current, baseline, fields, commit, restore, save, undo: undoFields, missing, onMissing }: FieldToggleOptions<F>): InstantToggleBinding {
	const rollbackRef = useRef<{ form: F; baseline: F } | null>(null);
	const undoTargetRef = useRef<F | null>(null);
	const pendingFieldsRef = useRef<F | null>(null);
	const pendingUndoRef = useRef(false);

	return useInstantToggle({
		key,
		label,
		checked,
		locked,
		onCopy,
		offCopy,
		missing,
		onMissing,
		onOptimistic: (next, undo) => {
			rollbackRef.current = { form: current, baseline };
			pendingUndoRef.current = undo;
			const previous = undo ? undoTargetRef.current : null;
			const target = previous ? (undoFields?.(current, previous) ?? previous) : fields(next);
			pendingFieldsRef.current = target;
			commit(target);
		},
		write: (next) => save(pendingFieldsRef.current ?? fields(next)),
		onCommitted: () => {
			if (!pendingUndoRef.current && rollbackRef.current) undoTargetRef.current = rollbackRef.current.form;
		},
		onRollback: () => {
			if (rollbackRef.current) restore(rollbackRef.current.form, rollbackRef.current.baseline);
		},
	});
}
