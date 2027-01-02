// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FairQueueInfoTip } from "./fair-queue-info-tip";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (original) => ({ ...(await original<object>()), useReducedMotion: () => motion.reduce }));

let root: Root;
let host: HTMLDivElement;
const people = () => [...document.body.querySelectorAll("svg[role=img] text")].map((node) => node.textContent).join("");
const open = async () => {
	await act(async () => root.render(<FairQueueInfoTip />));
	await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="페어큐 (FairQueue™) 설명 보기"]')!.click());
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	motion.reduce = false;
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("FairQueueInfoTip", () => {
	it("곡을 하나씩 넣어 두 순서를 보여 준 뒤 처음부터 반복해요", async () => {
		await open();
		expect(people()).toBe("AA");
		for (let i = 0; i < 5; i++) await act(async () => vi.advanceTimersByTime(800));
		expect(people()).toBe("AAABBC" + "ABCABA");
		expect(document.body.textContent).toContain("C는 5곡 뒤에 들어요");
		expect(document.body.textContent).toContain("C는 2곡 뒤에 들어요");
		await act(async () => vi.advanceTimersByTime(2700));
		expect(people()).toBe("AA");
	});

	it("움직임 줄이기를 켜면 결과만 바로 보여 줘요", async () => {
		motion.reduce = true;
		await open();
		expect(people()).toBe("AAABBC" + "ABCABA");
		await act(async () => vi.advanceTimersByTime(10_000));
		expect(people()).toBe("AAABBC" + "ABCABA");
	});
});
