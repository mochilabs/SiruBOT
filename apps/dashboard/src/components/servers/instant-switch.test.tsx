// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

import { InstantSwitch, useInstantToggle } from "./instant-switch";

const notify = vi.hoisted(() => ({
	notifyUndoable: vi.fn(),
	notifySaved: vi.fn(),
	notifyApiError: vi.fn(),
}));
vi.mock("@/lib/notify", () => notify);

interface HarnessProps {
	write: (next: boolean) => Promise<{ ok: true }>;
	missing?: () => string | null;
	onMissing?: (reason: string) => void;
	locked?: boolean;
	onSettled?: () => void;
	onCommitted?: (next: boolean) => void;
}

let host: HTMLDivElement;
let root: Root;
let history: boolean[];

function Harness({ write, missing, onMissing, locked, onSettled, onCommitted }: HarnessProps) {
	const [checked, setChecked] = useState(false);
	const binding = useInstantToggle({
		key: "feature:test",
		label: "테스트",
		checked,
		locked,
		onCopy: "켰어요.",
		offCopy: "껐어요.",
		missing,
		onMissing,
		onOptimistic: (next) => {
			history.push(next);
			setChecked(next);
		},
		write,
		onCommitted,
		onRollback: (previous) => setChecked(previous),
		onSettled,
	});
	return <InstantSwitch binding={binding} aria-label="테스트 켜기" />;
}

const switchEl = () => host.querySelector<HTMLElement>('[role="switch"]')!;
const isChecked = () => switchEl().getAttribute("aria-checked") === "true";
const click = () => act(async () => switchEl().click());

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	Object.values(notify).forEach((fn) => fn.mockReset());
	history = [];
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("useInstantToggle", () => {
	it("flips optimistically, locks while writing, then toasts with undo and settles", async () => {
		let resolve!: (value: { ok: true }) => void;
		const write = vi.fn(() => new Promise<{ ok: true }>((done) => { resolve = done; }));
		const onSettled = vi.fn();
		const onCommitted = vi.fn();
		await act(async () => root.render(<Harness write={write} onSettled={onSettled} onCommitted={onCommitted} />));
		await click();
		expect(isChecked()).toBe(true);
		expect(write).toHaveBeenCalledWith(true);
		expect(switchEl().hasAttribute("disabled") || switchEl().getAttribute("aria-disabled") === "true" || switchEl().getAttribute("data-disabled") !== null).toBe(true);
		await click();
		expect(write).toHaveBeenCalledOnce();
		await act(async () => resolve({ ok: true }));
		expect(onCommitted).toHaveBeenCalledWith(true, { ok: true });
		expect(onSettled).toHaveBeenCalledOnce();
		expect(notify.notifyUndoable).toHaveBeenCalledWith("feature:test", "켰어요.", expect.any(Function));
		expect(notify.notifyApiError).not.toHaveBeenCalled();
	});

	it("rolls back and reports the error when the write fails", async () => {
		const failure = new ApiError("실패했어요.", true, 500);
		const write = vi.fn().mockRejectedValue(failure);
		await act(async () => root.render(<Harness write={write} />));
		await click();
		expect(isChecked()).toBe(false);
		expect(notify.notifyApiError).toHaveBeenCalledWith(failure, "테스트 상태를 바꾸지 못했어요.");
		expect(notify.notifyUndoable).not.toHaveBeenCalled();
	});

	it("undo writes the previous value and shows the plain confirmation without another undo", async () => {
		const write = vi.fn(async () => ({ ok: true as const }));
		await act(async () => root.render(<Harness write={write} />));
		await click();
		expect(isChecked()).toBe(true);
		const undo = notify.notifyUndoable.mock.calls[0]![2] as () => void;
		await act(async () => undo());
		expect(write).toHaveBeenNthCalledWith(2, false);
		expect(isChecked()).toBe(false);
		expect(notify.notifySaved).toHaveBeenCalledWith("되돌렸어요.", null);
		expect(notify.notifyUndoable).toHaveBeenCalledOnce();
	});

	it("hands over to the pending-enable handler instead of writing when a value is missing", async () => {
		const write = vi.fn(async () => ({ ok: true as const }));
		const onMissing = vi.fn();
		await act(async () => root.render(<Harness write={write} missing={() => "채널을 골라 주세요"} onMissing={onMissing} />));
		await click();
		expect(onMissing).toHaveBeenCalledWith("채널을 골라 주세요");
		expect(write).not.toHaveBeenCalled();
		expect(history).toEqual([]);
		expect(isChecked()).toBe(false);
	});

	it("does nothing while locked", async () => {
		const write = vi.fn(async () => ({ ok: true as const }));
		await act(async () => root.render(<Harness write={write} locked />));
		await click();
		expect(write).not.toHaveBeenCalled();
		expect(isChecked()).toBe(false);
	});

	it("disables other InstantSwitches while an instant save is in flight", async () => {
		let resolveFirst!: (value: { ok: true }) => void;
		const writeFirst = vi.fn(() => new Promise<{ ok: true }>((done) => { resolveFirst = done; }));
		const writeSecond = vi.fn(async () => ({ ok: true as const }));

		function Pair() {
			const [first, setFirst] = useState(false);
			const [second, setSecond] = useState(false);
			const a = useInstantToggle({
				key: "feature:a",
				label: "A",
				checked: first,
				onCopy: "A 켬",
				offCopy: "A 끔",
				onOptimistic: (next) => setFirst(next),
				write: writeFirst,
				onRollback: (previous) => setFirst(previous),
			});
			const b = useInstantToggle({
				key: "feature:b",
				label: "B",
				checked: second,
				onCopy: "B 켬",
				offCopy: "B 끔",
				onOptimistic: (next) => setSecond(next),
				write: writeSecond,
				onRollback: (previous) => setSecond(previous),
			});
			return (
				<>
					<InstantSwitch binding={a} aria-label="스위치 A" />
					<InstantSwitch binding={b} aria-label="스위치 B" />
				</>
			);
		}

		await act(async () => root.render(<Pair />));
		const [swA, swB] = Array.from(host.querySelectorAll<HTMLElement>('[role="switch"]'));
		await act(async () => swA!.click());
		expect(writeFirst).toHaveBeenCalledOnce();
		expect(swB!.hasAttribute("disabled") || swB!.getAttribute("aria-disabled") === "true" || swB!.getAttribute("data-disabled") !== null).toBe(true);
		await act(async () => swB!.click());
		expect(writeSecond).not.toHaveBeenCalled();

		await act(async () => resolveFirst({ ok: true }));
		expect(swB!.hasAttribute("disabled")).toBe(false);
		expect(swB!.getAttribute("aria-disabled")).not.toBe("true");
		await act(async () => swB!.click());
		expect(writeSecond).toHaveBeenCalledOnce();
	});
});
