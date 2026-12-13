// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AiPolicy } from "@/types/settings";

import { AiSettings } from "./ai-settings";

const CHANNELS = [
	{ id: "c1", name: "일반", type: 4, parentId: null, position: 0 },
	{ id: "101", name: "잡담", type: 0, parentId: "c1", position: 0 },
	{ id: "102", name: "메모", type: 0, parentId: "c1", position: 1 },
];

const remote = vi.hoisted(() => ({ policy: null as AiPolicy | null }));
vi.mock("@/lib/swr", () => ({
	createApiFetcher: () => vi.fn(),
	fetchWithSessionRetry: (url: string, init: RequestInit) => fetch(url, init),
	useGuildResource: (_guildId: string, path: string) =>
		path === "/ai"
			? { data: remote.policy, error: undefined, isLoading: false, mutate: vi.fn(), guildUrl: "/api/servers/g/ai", redirectToLogin: vi.fn() }
			: { data: { channels: CHANNELS }, error: undefined, isLoading: false, mutate: vi.fn(), guildUrl: "/api/servers/g/channels", redirectToLogin: vi.fn() },
}));
vi.mock("@/lib/notify", () => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
	fetchMock = vi.fn(async (_url: string, init: RequestInit) => new Response(JSON.stringify({ ...remote.policy, ...JSON.parse(init.body as string) }), { status: 200 }));
	vi.stubGlobal("fetch", fetchMock);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("AiSettings", () => {
	it("flips the server default through /ai after confirming, keeping channels turned off", async () => {
		remote.policy = { enabled: true, enabledChannelIds: [], disabledChannelIds: ["101"], historyCount: 0 };
		await act(async () => root.render(<AiSettings guildId="g" />));

		expect(host.textContent).toContain("기본값 · 켜짐 · 1개 채널에서 꺼짐");
		expect(host.textContent).toContain("1개 채널에서 켜져 있고, 1개에서 꺼져 있어요.");

		const headSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="AI 채팅 서버 기본값"]')!;
		await act(async () => headSwitch.click());
		const confirm = [...document.body.querySelectorAll("button")].find((button) => button.textContent === "꺼짐으로 바꾸기")!;
		await act(async () => confirm.click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0]![0]).toBe("/api/servers/g/ai");
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({ enabled: false, enabledChannelIds: [], disabledChannelIds: [] });
		expect(host.textContent).toContain("어느 채널에서도 답하지 않아요.");
	});
});
