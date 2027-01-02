import type { ErrorEvent } from "@sentry/nextjs";
import { maskVerifyLinks } from "@sirubot/utils/verifyLink";

const isPlainObject = (value: object): boolean => {
	const prototype: unknown = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
};

function redact<T>(value: T, seen = new WeakMap<object, unknown>()): T {
	if (typeof value === "string") return maskVerifyLinks(value) as T;
	if (typeof value !== "object" || value === null || (!Array.isArray(value) && !isPlainObject(value))) return value;
	const known = seen.get(value);
	if (known) return known as T;
	const copy: Record<string, unknown> | unknown[] = Array.isArray(value) ? [] : {};
	seen.set(value, copy);
	for (const [key, item] of Object.entries(value)) (copy as Record<string, unknown>)[key] = redact(item, seen);
	return copy as T;
}

/** The SDK keeps live objects in `sdkProcessingMetadata` and never sends them. */
export function redactVerifyEvent({ sdkProcessingMetadata, ...event }: ErrorEvent): ErrorEvent {
	return { ...redact(event), ...(sdkProcessingMetadata ? { sdkProcessingMetadata } : {}) };
}

export const redactVerifySpan = <T>(span: T): T => redact(span);
