"use client";

import { useEffect, useRef, useState } from "react";

interface ResourceFormOptions<T, S, P = T> {
	data: S | undefined;
	map: (source: S) => T;
	save: (payload: P) => Promise<S>;
	toPayload?: (form: T, baseline: T) => P;
}

function fieldChanged(value: unknown, saved: unknown): boolean {
	if (Array.isArray(value) && Array.isArray(saved)) {
		return value.length !== saved.length || value.some((item, index) => item !== saved[index]);
	}
	return value !== saved;
}

export function diffFormFields<T extends object>(form: T, baseline: T): Partial<T> {
	const patch: Partial<T> = {};
	for (const key of Object.keys(form) as (keyof T)[]) {
		if (fieldChanged(form[key], baseline[key])) patch[key] = form[key];
	}
	return patch;
}

function isDirty<T extends object>(form: T, baseline: T): boolean {
	return (Object.keys(form) as (keyof T)[]).some((key) => fieldChanged(form[key], baseline[key]));
}

/** map은 안정 참조(모듈 수준 함수)로 전달해야 함 */
export function useResourceForm<T extends object, S, P = T>({ data, map, save, toPayload }: ResourceFormOptions<T, S, P>) {
	const [form, setForm] = useState<T | null>(null);
	const [baseline, setBaseline] = useState<T | null>(null);
	const [dirty, setDirty] = useState(false);
	const [saving, setSaving] = useState(false);
	const dirtyRef = useRef(false);
	const baselineRef = useRef<T | null>(null);
	const formRef = useRef<T | null>(null);
	const pendingRef = useRef<Promise<S | null> | null>(null);

	useEffect(() => {
		if (data !== undefined && !dirtyRef.current && !pendingRef.current) {
			const next = map(data);
			baselineRef.current = next;
			formRef.current = next;
			setBaseline(next);
			setForm(next);
		}
	}, [data, map]);

	const apply = (nextForm: T, nextBaseline: T) => {
		baselineRef.current = nextBaseline;
		formRef.current = nextForm;
		dirtyRef.current = isDirty(nextForm, nextBaseline);
		setDirty(dirtyRef.current);
		setBaseline(nextBaseline);
		setForm(nextForm);
	};

	const patch = (next: Partial<T>) => {
		if (!formRef.current || !baselineRef.current || pendingRef.current) return;
		apply({ ...formRef.current, ...next }, baselineRef.current);
	};

	const commitExternal = (fields: Partial<T>) => {
		if (!formRef.current || !baselineRef.current) return;
		apply({ ...formRef.current, ...fields }, { ...baselineRef.current, ...fields });
	};

	const restoreExternal = (formFields: Partial<T>, baselineFields: Partial<T>) => {
		if (!formRef.current || !baselineRef.current) return;
		apply({ ...formRef.current, ...formFields }, { ...baselineRef.current, ...baselineFields });
	};

	const reset = () => {
		if (!baselineRef.current || pendingRef.current) return;
		apply(baselineRef.current, baselineRef.current);
	};

	const submit = (): Promise<S | null> => {
		if (pendingRef.current) return pendingRef.current;
		if (!formRef.current) return Promise.resolve(null);
		setSaving(true);
		const payload =
			toPayload && baselineRef.current
				? toPayload(formRef.current, baselineRef.current)
				: (formRef.current as unknown as P);
		const request = save(payload)
			.then((next) => {
				const saved = map(next);
				apply(saved, saved);
				return next;
			})
			.finally(() => {
				pendingRef.current = null;
				setSaving(false);
			});
		pendingRef.current = request;
		return request;
	};

	return { form, baseline, dirty, saving, patch, commitExternal, restoreExternal, reset, submit };
}
