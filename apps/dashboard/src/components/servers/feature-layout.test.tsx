// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeatureAdvanced, FeatureOffNotice, FeatureScreen, FeatureSection, SettingsToggleRow } from "./feature-layout";

let host: HTMLDivElement;
let root: Root;

const render = (node: ReactNode) => act(async () => root.render(node));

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
	vi.restoreAllMocks();
});

describe("FeatureSection", () => {
	it("always shows its body and renders the action next to the title", async () => {
		await render(
			<FeatureSection title="재생" action={<button type="button">사용</button>}>
				<input aria-label="필드" />
			</FeatureSection>,
		);
		expect(host.querySelector("h3")?.textContent).toBe("재생");
		expect(host.querySelector("button[aria-expanded]")).toBeNull();
		expect(host.querySelector<HTMLElement>('[aria-label="필드"]')?.closest("[hidden]")).toBeNull();
		expect(host.textContent).toContain("사용");
	});

	it("drops its own card inside FeatureAdvanced so cards do not nest", async () => {
		await render(
			<FeatureScreen>
				<FeatureSection title="바깥">바깥 본문</FeatureSection>
				<FeatureAdvanced>
					<FeatureSection title="안쪽">안쪽 본문</FeatureSection>
				</FeatureAdvanced>
			</FeatureScreen>,
		);
		const section = (title: string) =>
			Array.from(host.querySelectorAll<HTMLElement>("section[data-feature-section]")).find((el) => el.querySelector("h3")?.textContent === title);
		expect(section("바깥")?.className).toContain("bg-card");
		expect(section("안쪽")?.className).not.toContain("bg-card");
	});
});

describe("FeatureAdvanced", () => {
	it("starts closed, toggles aria-expanded and keeps the body mounted", async () => {
		await render(
			<FeatureScreen>
				<FeatureAdvanced summary="3개 옵션">
					<input aria-label="필드" />
				</FeatureAdvanced>
			</FeatureScreen>,
		);
		const button = host.querySelector("button")!;
		const body = host.querySelector<HTMLElement>(`#${button.getAttribute("aria-controls")}`)!;
		expect(button.getAttribute("aria-expanded")).toBe("false");
		expect(body.hidden).toBe(true);
		expect(host.querySelector('[aria-label="필드"]')).not.toBeNull();
		expect(host.textContent).toContain("3개 옵션");
		await act(async () => button.click());
		expect(button.getAttribute("aria-expanded")).toBe("true");
		expect(body.hidden).toBe(false);
	});

	it("logs an error when a second one renders on the same screen", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		await render(
			<FeatureScreen>
				<FeatureAdvanced>하나</FeatureAdvanced>
			</FeatureScreen>,
		);
		expect(error).not.toHaveBeenCalled();
		await render(
			<FeatureScreen>
				<FeatureAdvanced>하나</FeatureAdvanced>
				<FeatureAdvanced>둘</FeatureAdvanced>
			</FeatureScreen>,
		);
		expect(error).toHaveBeenCalledWith("FeatureAdvanced는 한 화면에 하나만 둘 수 있어요.");
	});
});

describe("SettingsToggleRow", () => {
	it("renders title, description and control", async () => {
		await render(<SettingsToggleRow title="무음 스킵" description="설명" control={<button type="button">스위치</button>} />);
		expect(host.textContent).toContain("무음 스킵");
		expect(host.textContent).toContain("설명");
		expect(host.textContent).toContain("스위치");
	});
});

describe("FeatureOffNotice", () => {
	it("renders one status box with the message and an optional action", async () => {
		await render(<FeatureOffNotice action={<button type="button">켜기</button>}>꺼져 있어요.</FeatureOffNotice>);

		const notice = host.querySelector('[role="status"]');
		expect(notice?.textContent).toContain("꺼져 있어요.");
		expect(notice?.querySelector("button")?.textContent).toBe("켜기");
	});
});
