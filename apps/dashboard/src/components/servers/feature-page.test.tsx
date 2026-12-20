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
	it("shows no off banner and keeps children editable", async () => {
		await render(
			<FeaturePage header={header}>
				<input aria-label="방 이름" />
			</FeaturePage>,
		);

		expect(host.querySelector('[role="status"]')).toBeNull();
		const input = host.querySelector<HTMLInputElement>('input[aria-label="방 이름"]');
		expect(input?.disabled).toBe(false);
		expect(input?.closest("[inert], [hidden]")).toBeNull();
	});

	it("shows the description under the title", async () => {
		await render(
			<FeaturePage header={header}>
				<input aria-label="방 이름" />
			</FeaturePage>,
		);
		expect(host.querySelector("header")?.textContent).toContain("설명");
	});
});
