// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GUILD_SETTINGS_DEFAULTS, type GuildSettings } from "@/lib/schemas";

import { EmbedFixSettings, EmojiEnlargeSettings, QuoteSettings } from "./chat-tools-settings";

const remote = vi.hoisted(() => ({ settings: null as GuildSettings | null, mutate: vi.fn() }));
vi.mock("@/lib/swr", () => ({
	createApiFetcher: () => vi.fn(),
	useGuildResource: (_guildId: string, path: string) =>
		path === "/settings"
			? { data: remote.settings, error: undefined, isLoading: false, mutate: remote.mutate, guildUrl: "/api/servers/g/settings", redirectToLogin: vi.fn() }
			: { data: { channels: [{ id: "101", name: "일반", type: 0, parentId: null, position: 0 }] }, error: undefined, isLoading: false, mutate: vi.fn(), guildUrl: "/api/servers/g/channels", redirectToLogin: vi.fn() },
}));
vi.mock("@/lib/notify", () => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

const render = (node: ReactNode) => act(async () => root.render(node));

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

describe("chat-tools split screens", () => {
	it("EmojiEnlargeSettings keeps controls visible when off and turns on with the server default on", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, emojiEnlargeEnabled: false, emojiEnlargeEnabledChannelIds: [], emojiEnlargeDisabledChannelIds: [] };
		await render(<EmojiEnlargeSettings guildId="g" />);

		const headSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="이모지 확대 켜기"]')!;
		expect(headSwitch.getAttribute("aria-checked")).toBe("false");
		expect(host.textContent).toContain("꺼져 있어요.");
		expect(host.textContent).toContain("동작 범위");
		expect(host.textContent).not.toContain("카운팅");

		await act(async () => headSwitch.click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
			emojiEnlargeEnabled: true,
			emojiEnlargeEnabledChannelIds: [],
			emojiEnlargeDisabledChannelIds: [],
		});
	});

	it("QuoteSettings shows picked channels as on and clears every channel value when switched off", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, quoteEnabled: false, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: [] };
		await render(<QuoteSettings guildId="g" />);

		const headSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="메시지 인용 켜기"]')!;
		expect(headSwitch.getAttribute("aria-checked")).toBe("true");
		await act(async () => headSwitch.click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: [], quoteDisabledChannelIds: [] });
	});

	it("QuoteSettings tells how many channels were turned off from Discord under all channels", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, quoteEnabled: true, quoteEnabledChannelIds: [], quoteDisabledChannelIds: ["101", "102"] };
		await render(<QuoteSettings guildId="g" />);

		expect(host.textContent).toContain("따로 끈 채널 2개는 계속 꺼져 있어요.");
	});

	it("EmbedFixSettings keeps site chips as draft, writes suppressOriginal immediately, and nests translation in advanced", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, embedFixEnabled: true, embedFixSites: ["x"], embedFixSuppressOriginal: false };
		await render(<EmbedFixSettings guildId="g" />);

		const siteButtons = host.querySelectorAll<HTMLButtonElement>('[aria-label="복구할 사이트"] button');
		expect(siteButtons.length).toBe(7);

		await act(async () => siteButtons[1]!.click());
		expect(fetchMock).not.toHaveBeenCalled();

		const suppressSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="원본 임베드 숨기기"]')!;
		await act(async () => suppressSwitch.click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ embedFixSuppressOriginal: true });
		expect(host.textContent).toContain("고급");
		expect(host.textContent).not.toContain("카운팅");
	});
});
