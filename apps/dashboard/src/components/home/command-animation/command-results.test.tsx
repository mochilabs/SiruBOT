// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { commandResult, MusicPanelMessage } from "./command-results";
import { slideConfigs, type SlideId } from "./data";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

const slide = (id: SlideId) => slideConfigs.find((config) => config.id === id)!;

function renderSlide(id: SlideId, clicked = false) {
	act(() => root.render(<>{commandResult(slide(id), clicked, false)}</>));
	return container.textContent ?? "";
}

describe("홈 Discord 데모 응답", () => {
	it("모든 장면이 실제 봇 응답을 그려요", () => {
		for (const config of slideConfigs) {
			renderSlide(config.id);
			expect(container.childElementCount, config.id).toBeGreaterThan(0);
		}
	});

	it("/재생은 버튼 없이 봇의 추가 안내와 대기 순번만 보여요", () => {
		const text = renderSlide("play");
		expect(text).toContain("노래를 대기열에 추가했어요.");
		expect(text).toMatch(/대기열 4번째 · 약 .+ 뒤 재생/);
		expect(container.querySelector("button")).toBeNull();
	});

	it("/음악 플레이어에는 봇과 같은 조작 버튼 5개와 대기열, 더 보기가 있어요", () => {
		renderSlide("nowplaying");
		const labels = [...container.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"));
		expect(labels).toEqual(["Discord 이전 곡", "Discord 일시정지", "Discord 다음 곡", "Discord 정지", "Discord 반복 꺼짐", "대기열 2곡", "더 보기"]);
	});

	it("입장·퇴장 인사는 기본 문구와 카드를 보내요", () => {
		expect(renderSlide("welcome")).toContain("@지우님이 입장했어요. 반가워요!");
		expect(container.querySelector("img[src*='demo-welcome.webp']")).not.toBeNull();
		expect(renderSlide("goodbye")).toContain("지우님이 서버를 떠났어요.");
		expect(container.querySelector("img[src*='demo-goodbye']")).not.toBeNull();
	});

	it("역할 패널 버튼을 누르면 나만 보는 답장으로 역할을 받고, 다시 누르면 해제해요", () => {
		expect(renderSlide("rolePanel")).not.toContain("역할을 받았어요.");
		expect(renderSlide("rolePanel", true)).toContain("@게이머 역할을 받았어요.");
		expect(container.textContent).toContain("나만 볼 수 있어요");

		const gamer = container.querySelector<HTMLButtonElement>("[aria-label='게이머 역할 해제']")!;
		act(() => gamer.click());
		expect(container.textContent).toContain("@게이머 역할을 해제했어요.");
	});

	it("음악 패널은 비어 있을 때 사용법을 보이고, 곡이 들어오면 같은 메시지가 컨트롤러로 바뀌어요", () => {
		act(() => root.render(<MusicPanelMessage state="idle" playing={false} />));
		expect(container.textContent).toContain("재생 중인 곡이 없어요");
		expect(container.textContent).toContain("곡 제목이나 링크를 입력하면 바로 재생해요.");
		act(() => root.render(<MusicPanelMessage state="playing" playing={false} />));
		expect(container.textContent).toContain("에서 재생 중");
		expect(container.querySelector("[aria-label='Discord 다음 곡']")).not.toBeNull();
	});
});
