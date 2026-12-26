// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GUILD_SETTINGS_DEFAULTS, type GuildSettings } from "@/lib/schemas";

import { CountingSettings } from "./counting-settings";

const remote = vi.hoisted(() => ({ settings: null as GuildSettings | null, mutate: vi.fn() }));
vi.mock("@/lib/swr", () => ({
	createApiFetcher: () => vi.fn(),
	useGuildResource: (_guildId: string, path: string) =>
		path === "/settings"
			? { data: remote.settings, error: undefined, isLoading: false, mutate: remote.mutate, guildUrl: "/api/servers/g/settings", redirectToLogin: vi.fn() }
			: { data: { channels: [{ id: "101", name: "카운팅", type: 0, parentId: null, position: 0 }] }, error: undefined, isLoading: false, mutate: vi.fn(), guildUrl: "/api/servers/g/channels", redirectToLogin: vi.fn() },
}));
vi.mock("@/lib/notify", () => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

const headSwitch = () => host.querySelector<HTMLElement>('[role="switch"][aria-label="카운팅 켜기"]')!;
const render = () => act(async () => root.render(<CountingSettings guildId="g" />));

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
	fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
		new Response(JSON.stringify({ ...remote.settings, ...JSON.parse(init.body as string) }), { status: 200 }),
	);
	vi.stubGlobal("fetch", fetchMock);
	remote.mutate.mockReset();
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("CountingSettings", () => {
	it("shows the off state in the header and keeps the channel field visible when disabled", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, countingEnabled: false, countingChannelId: null };
		await render();

		expect(headSwitch().getAttribute("aria-checked")).toBe("false");
		expect(host.textContent).toContain("꺼짐");
		expect(host.textContent).toContain("카운팅할 채널");
	});

	it("enters pending enable without a request when channel is missing, and cancels cleanly on toggle off", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, countingEnabled: false, countingChannelId: null };
		await render();

		await act(async () => headSwitch().click());

		expect(fetchMock).not.toHaveBeenCalled();
		expect(headSwitch().getAttribute("aria-checked")).toBe("true");
		expect(host.textContent).toContain("켜려면 카운팅할 채널을 골라 주세요.");

		await act(async () => headSwitch().click());

		expect(fetchMock).not.toHaveBeenCalled();
		expect(headSwitch().getAttribute("aria-checked")).toBe("false");
	});

	it("writes countingEnabled immediately when a channel is already saved", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, countingEnabled: false, countingChannelId: "101" };
		await render();

		await act(async () => headSwitch().click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0]![1].method).toBe("PUT");
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ countingEnabled: true });
	});
});
