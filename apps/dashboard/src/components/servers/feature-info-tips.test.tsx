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
const text = () => document.body.textContent ?? "";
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
	it("허니팟은 함정 채널에 쓴 뒤에야 걸려요", async () => {
		await open(<TrapInfoTip />);
		expect(text()).toContain("채널마다 글을 남겨요");
		await pass(2, 1100);
		expect(text()).toContain("함정 채널에 쓰는 순간 걸려요");
		await pass(1, 1100);
		expect(text()).toContain("다른 채널에 쓴 글까지 지우고");
	});

	it("스타보드는 기준 수를 채우면 올라가요", async () => {
		await open(<StarboardInfoTip />);
		await pass(3, 800);
		expect(text()).not.toContain("스타보드에 올라갔어요");
		await pass(1, 800);
		expect(text()).toContain("스타보드에 올라갔어요");
	});

	it("임시 음성 채널은 방이 생기고 비면 사라져요", async () => {
		await open(<TempVoiceInfoTip />);
		await pass(1, 1300);
		expect(text()).toContain("내 이름으로 된 방이 생기고");
		await pass(3, 1300);
		expect(text()).toContain("저절로 사라져요");
	});

	it("음성 안내와 곡 전환 설명도 열려요", async () => {
		await open(<AnnounceInfoTip mode="interrupt" />);
		expect(document.body.querySelector('svg[role="img"]')?.getAttribute("aria-label")).toContain("2는 건너뛰어요");
		await act(async () => root.render(null));
		await open(<MixerInfoTip kind="normalization" />);
		expect(text()).toContain("작은 곡을 키우지는 않아요");
	});
});
