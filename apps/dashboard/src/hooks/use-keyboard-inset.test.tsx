// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useKeyboardInset } from "./use-keyboard-inset";

let root: Root;
let host: HTMLDivElement;
const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });

function Probe() {
	const inset = useKeyboardInset();
	return <input data-inset={inset ? `${inset.bottom},${inset.maxHeight}` : "none"} />;
}
const inset = () => host.querySelector("input")!.dataset.inset;
const keyboard = (height: number) => Object.assign(viewport, { height });

beforeEach(async () => {
	vi.useFakeTimers();
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("visualViewport", viewport);
	vi.stubGlobal("innerHeight", 800);
	keyboard(800);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
	await act(async () => root.render(<Probe />));
	await act(async () => host.querySelector("input")!.focus());
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("useKeyboardInset", () => {
	it("키보드가 올라오면 그만큼 띄우고, 내려가면 원래대로 돌아와요", async () => {
		expect(inset()).toBe("none");
		keyboard(400);
		await act(async () => viewport.dispatchEvent(new Event("resize")));
		expect(inset()).toBe("400,384");
		keyboard(800);
		await act(async () => viewport.dispatchEvent(new Event("resize")));
		expect(inset()).toBe("none");
	});

	it("알림 없이 키보드 높이가 또 바뀌어도 곧 따라가요", async () => {
		keyboard(330);
		await act(async () => viewport.dispatchEvent(new Event("resize")));
		expect(inset()).toBe("470,314");
		keyboard(392);
		await act(async () => vi.advanceTimersByTime(900));
		expect(inset()).toBe("408,376");
	});
});
