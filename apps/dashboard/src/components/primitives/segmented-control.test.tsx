// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SegmentedControl } from "./segmented-control";

const OPTIONS = [
	{ value: "off", label: "끄기" },
	{ value: "channels", label: "채널" },
	{ value: "all", label: "전체" },
] as const;

type Mode = (typeof OPTIONS)[number]["value"];

let host: HTMLDivElement;
let root: Root;

function Harness({ disabled, onChange }: { disabled?: boolean; onChange?: (value: Mode) => void }) {
	const [value, setValue] = useState<Mode>("channels");
	return (
		<SegmentedControl
			label="동작 범위"
			value={value}
			options={OPTIONS}
			disabled={disabled}
			onChange={(next) => {
				onChange?.(next);
				setValue(next);
			}}
		/>
	);
}

const radios = () => [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')];

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("SegmentedControl", () => {
	it("renders a radiogroup with aria-checked and a single tab stop", async () => {
		await act(async () => root.render(<Harness />));
		expect(host.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe("동작 범위");
		expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
		expect(radios().map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
	});

	it("selects on click", async () => {
		const onChange = vi.fn();
		await act(async () => root.render(<Harness onChange={onChange} />));
		await act(async () => radios()[2]!.click());
		expect(onChange).toHaveBeenCalledWith("all");
		expect(radios()[2]!.getAttribute("aria-checked")).toBe("true");
	});

	it("moves selection and focus with arrow keys and wraps around", async () => {
		await act(async () => root.render(<Harness />));
		const press = async (key: string) =>
			act(async () => {
				(document.activeElement ?? radios()[1]!).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
			});
		radios()[1]!.focus();
		await press("ArrowRight");
		expect(radios()[2]!.getAttribute("aria-checked")).toBe("true");
		expect(document.activeElement).toBe(radios()[2]);
		await press("ArrowRight");
		expect(radios()[0]!.getAttribute("aria-checked")).toBe("true");
		await press("ArrowLeft");
		expect(radios()[2]!.getAttribute("aria-checked")).toBe("true");
		await press("Home");
		expect(radios()[0]!.getAttribute("aria-checked")).toBe("true");
		await press("End");
		expect(radios()[2]!.getAttribute("aria-checked")).toBe("true");
	});

	it("disables every option and ignores input", async () => {
		const onChange = vi.fn();
		await act(async () => root.render(<Harness disabled onChange={onChange} />));
		expect(radios().every((r) => r.disabled)).toBe(true);
		await act(async () => radios()[0]!.click());
		expect(onChange).not.toHaveBeenCalled();
	});
});
