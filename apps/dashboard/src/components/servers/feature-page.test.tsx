// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeaturePage } from "./feature-page";

vi.mock("next/navigation", () => ({ usePathname: () => "/servers/fixture" }));

let host: HTMLDivElement;
let root: Root;

const render = (node: ReactNode) => act(async () => root.render(node));
const header = { icon: <span aria-hidden />, title: "임시 음성", description: "설명" };
const DEFAULT_OFF_NOTICE = "꺼져 있어요. 설정은 미리 바꿔둘 수 있고, 켜면 바로 적용돼요.";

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

describe("FeaturePage", () => {
	it("shows the default off notice and keeps children visible and editable when enabled is false", async () => {
		await render(
			<FeaturePage header={header} enabled={false}>
				<input aria-label="방 이름" />
			</FeaturePage>,
		);

		expect(host.textContent).toContain(DEFAULT_OFF_NOTICE);
		const input = host.querySelector<HTMLInputElement>('input[aria-label="방 이름"]');
		expect(input).not.toBeNull();
		expect(input?.disabled).toBe(false);
		expect(input?.closest("[inert], [hidden]")).toBeNull();
	});

	it("supports overriding the off notice text", async () => {
		await render(
			<FeaturePage header={header} enabled={false} offNotice="꺼져 있어요. 채널을 고르고 저장하면 켜져요.">
				<input aria-label="채널" />
			</FeaturePage>,
		);

		expect(host.textContent).toContain("꺼져 있어요. 채널을 고르고 저장하면 켜져요.");
		expect(host.textContent).not.toContain(DEFAULT_OFF_NOTICE);
		expect(host.querySelector('input[aria-label="채널"]')).not.toBeNull();
	});

	it("omits the off notice when enabled is true or undefined", async () => {
		await render(
			<FeaturePage header={header} enabled={true}>
				<input aria-label="방 이름" />
			</FeaturePage>,
		);
		expect(host.textContent).not.toContain(DEFAULT_OFF_NOTICE);
		expect(host.querySelector('input[aria-label="방 이름"]')).not.toBeNull();

		await render(
			<FeaturePage header={header}>
				<input aria-label="방 이름" />
			</FeaturePage>,
		);
		expect(host.textContent).not.toContain(DEFAULT_OFF_NOTICE);
		expect(host.querySelector('input[aria-label="방 이름"]')).not.toBeNull();
	});
});
