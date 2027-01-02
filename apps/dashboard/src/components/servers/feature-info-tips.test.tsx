// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnnounceInfoTip, StarboardInfoTip, TempVoiceInfoTip, TrapInfoTip } from "./feature-info-tips";
import { MixerInfoTip } from "./mixer-info";

let root: Root;
let host: HTMLDivElement;
const open = async (tip: ReactNode) => {
	await act(async () => root.render(tip));
	await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label$="설명 보기"]')!.click());
};
const pass = async (times: number, ms: number) => {
	for (let i = 0; i < times; i++) await act(async () => vi.advanceTimersByTime(ms));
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
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("설정 설명 애니메이션", () => {
	const stage = () => document.body.querySelector('svg[role="img"]')!;
	const letters = () => [...stage().querySelectorAll("text")].map((node) => node.textContent).join(" ");

	it("허니팟은 함정 채널까지 글이 퍼져요", async () => {
		await open(<TrapInfoTip />);
		expect(letters().match(/!/g)).toHaveLength(1);
		await pass(2, 1100);
		expect(letters().match(/!/g)).toHaveLength(3);
	});

	it("스타보드는 기준 수를 채운 뒤에 올라가요", async () => {
		await open(<StarboardInfoTip />);
		await pass(3, 800);
		expect(letters().match(/A/g)).toHaveLength(1);
		await pass(1, 800);
		expect(letters().match(/A/g)).toHaveLength(2);
	});

	it("임시 음성 채널은 방이 생긴 뒤 친구가 들어와요", async () => {
		await open(<TempVoiceInfoTip />);
		expect(letters()).not.toContain("B");
		await pass(2, 1300);
		expect(letters()).toContain("B");
	});

	it.each([
		["음성 안내", <AnnounceInfoTip key="a" mode="interrupt" />],
		["크로스페이드", <MixerInfoTip key="c" kind="crossfade" />],
		["무음 스킵", <MixerInfoTip key="s" kind="silenceSkip" />],
		["자동 믹스", <MixerInfoTip key="m" kind="automix" />],
		["볼륨 정규화", <MixerInfoTip key="n" kind="normalization" />],
	])("%s 그림 밑에는 글을 쓰지 않아요", async (_name, tip) => {
		await open(tip);
		const popup = document.body.querySelector(".pop-in")!;
		expect(popup.querySelectorAll("p")).toHaveLength(1);
		expect(popup.lastElementChild?.tagName).not.toBe("P");
	});
});
