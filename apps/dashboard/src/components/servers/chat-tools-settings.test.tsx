// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GUILD_SETTINGS_DEFAULTS, type GuildSettings } from "@/lib/schemas";

import { EmbedFixSettings, EmojiEnlargeSettings, QuoteSettings } from "./chat-tools-settings";
import { SelectServerTab } from "./settings-shared";

const remote = vi.hoisted(() => ({ settings: null as GuildSettings | null, mutate: vi.fn() }));
vi.mock("@/lib/swr", () => ({
	createApiFetcher: () => vi.fn(),
	useGuildResource: (_guildId: string, path: string) =>
		path === "/settings"
			? { data: remote.settings, error: undefined, isLoading: false, mutate: remote.mutate, guildUrl: "/api/servers/g/settings", redirectToLogin: vi.fn() }
			: { data: { channels: CHANNELS }, error: undefined, isLoading: false, mutate: vi.fn(), guildUrl: "/api/servers/g/channels", redirectToLogin: vi.fn() },
}));
const notify = vi.hoisted(() => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));
vi.mock("@/lib/notify", () => notify);

const CHANNELS = [
	{ id: "c1", name: "일반", type: 4, parentId: null, position: 0 },
	{ id: "101", name: "잡담", type: 0, parentId: "c1", position: 0 },
	{ id: "102", name: "메모", type: 0, parentId: "c1", position: 1 },
	{ id: "103", name: "공지", type: 5, parentId: null, position: 0 },
	{ id: "104", name: "라운지", type: 2, parentId: "c1", position: 2 },
];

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
	notify.notifyUndoable.mockReset();
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call]![1].body as string) as Record<string, unknown>;
const buttonByText = (text: string) => [...document.body.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes(text));

describe("chat-tools split screens", () => {
	it("EmojiEnlargeSettings shows the default switch with its state and asks before turning the default on", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, emojiEnlargeEnabled: false, emojiEnlargeEnabledChannelIds: [], emojiEnlargeDisabledChannelIds: [] };
		await render(<EmojiEnlargeSettings guildId="g" />);

		const headSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="이모지 확대 서버 기본값"]')!;
		expect(headSwitch.getAttribute("aria-checked")).toBe("false");
		expect(host.textContent).toContain("기본값 · 꺼짐");
		expect(host.textContent).toContain("어느 채널에서도 동작하지 않아요.");
		expect(host.textContent).toContain("텍스트 채널 3개 모두에서 꺼져 있어요.");

		await act(async () => headSwitch.click());
		expect(fetchMock).not.toHaveBeenCalled();
		expect(document.body.textContent).toContain("기본값을 따르는 3개 채널에서 켜져요.");

		await act(async () => buttonByText("켜짐으로 바꾸기")!.click());
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(bodyOf(0)).toEqual({ emojiEnlargeEnabled: true, emojiEnlargeEnabledChannelIds: [], emojiEnlargeDisabledChannelIds: [] });
	});

	it("QuoteSettings keeps channels turned on when the default goes off and clears values equal to the new default", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, quoteEnabled: true, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: ["102"] };
		await render(<QuoteSettings guildId="g" />);

		const headSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="메시지 인용 서버 기본값"]')!;
		expect(headSwitch.getAttribute("aria-checked")).toBe("true");
		expect(host.textContent).toContain("2개 채널에서 켜져 있고, 1개에서 꺼져 있어요.");
		await act(async () => headSwitch.click());

		const dialog = document.body.textContent ?? "";
		expect(dialog).toContain("기본값을 따르는 1개 채널에서 꺼져요.");
		expect(dialog).toContain("따로 정해 둔 채널 중 1개는 기본값과 같아져서 정리돼요.");
		expect(dialog).toContain("따로 켜짐으로 둔 채널 1개는 그대로예요.");
		await act(async () => buttonByText("꺼짐으로 바꾸기")!.click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(bodyOf(0)).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: [] });
	});

	it("QuoteSettings stays active with the default off while a channel is on and links to the channel tab", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, quoteEnabled: false, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: [] };
		const selectTab = vi.fn();
		await render(
			<SelectServerTab.Provider value={selectTab}>
				<QuoteSettings guildId="g" />
			</SelectServerTab.Provider>,
		);

		expect(host.textContent).toContain("기본값 · 꺼짐 · 1개 채널에서 켜짐");
		expect(host.textContent).not.toContain("어느 채널에서도 동작하지 않아요.");
		await act(async () => buttonByText("채널별 기능 열기")!.click());
		expect(selectTab).toHaveBeenCalledWith("channel-features");
	});

	it("QuoteSettings counts values of deleted channels apart in the confirm dialog", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, quoteEnabled: true, quoteEnabledChannelIds: [], quoteDisabledChannelIds: ["101", "gone"] };
		await render(<QuoteSettings guildId="g" />);

		expect(host.textContent).toContain("기본값 · 켜짐 · 1개 채널에서 꺼짐");
		await act(async () => host.querySelector<HTMLElement>('[role="switch"][aria-label="메시지 인용 서버 기본값"]')!.click());
		const dialog = document.body.textContent ?? "";
		expect(dialog).toContain("따로 정해 둔 채널 중 1개는 기본값과 같아져서 정리돼요.");
		expect(dialog).toContain("지워진 채널에 남아 있던 값 1개도 정리돼요.");

		await act(async () => buttonByText("꺼짐으로 바꾸기")!.click());
		expect(bodyOf(0)).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: [], quoteDisabledChannelIds: [] });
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
