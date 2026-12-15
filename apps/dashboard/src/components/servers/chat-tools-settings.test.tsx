// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GUILD_SETTINGS_DEFAULTS, type GuildSettings } from "@/lib/schemas";

import { ChatToolsSettings } from "./chat-tools-settings";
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
const switchByLabel = (label: string) => host.querySelector<HTMLElement>(`[role="switch"][aria-label="${label}"]`)!;

describe("ChatToolsSettings", () => {
	it("shows all four utility feature sections with default switches and asks before turning emojiEnlarge on", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS };
		await render(<ChatToolsSettings guildId="g" />);

		expect(switchByLabel("이모지 확대 서버 기본값").getAttribute("aria-checked")).toBe("false");
		expect(switchByLabel("메시지 인용 서버 기본값").getAttribute("aria-checked")).toBe("false");
		expect(switchByLabel("항공편 조회 서버 기본값").getAttribute("aria-checked")).toBe("false");
		expect(switchByLabel("임베드 복구 서버 기본값").getAttribute("aria-checked")).toBe("false");
		expect(host.textContent).toContain("✈️");
		expect(host.textContent).toContain("텍스트 채널 3개 모두에서 꺼져 있어요.");

		await act(async () => switchByLabel("이모지 확대 서버 기본값").click());
		expect(fetchMock).not.toHaveBeenCalled();
		expect(document.body.textContent).toContain("기본값을 따르는 3개 채널에서 켜져요.");

		await act(async () => buttonByText("켜짐으로 바꾸기")!.click());
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(bodyOf(0)).toEqual({ emojiEnlargeEnabled: true, emojiEnlargeEnabledChannelIds: [], emojiEnlargeDisabledChannelIds: [] });
	});

	it("keeps channels turned on for quote when the default goes off and clears values equal to the new default", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, quoteEnabled: true, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: ["102"] };
		await render(<ChatToolsSettings guildId="g" />);

		const quoteSwitch = switchByLabel("메시지 인용 서버 기본값");
		expect(quoteSwitch.getAttribute("aria-checked")).toBe("true");
		expect(host.textContent).toContain("2개 채널에서 켜져 있고, 1개에서 꺼져 있어요.");
		await act(async () => quoteSwitch.click());

		const dialog = document.body.textContent ?? "";
		expect(dialog).toContain("기본값을 따르는 1개 채널에서 꺼져요.");
		expect(dialog).toContain("따로 정해 둔 채널 중 1개는 기본값과 같아져서 정리돼요.");
		expect(dialog).toContain("따로 켜짐으로 둔 채널 1개는 그대로예요.");
		await act(async () => buttonByText("꺼짐으로 바꾸기")!.click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(bodyOf(0)).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: [] });
	});

	it("toggles flight as a channel-scoped feature with confirm dialog and links to channel-features", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, flightEnabled: false, flightEnabledChannelIds: ["101"], flightDisabledChannelIds: [] };
		const selectTab = vi.fn();
		await render(
			<SelectServerTab.Provider value={selectTab}>
				<ChatToolsSettings guildId="g" />
			</SelectServerTab.Provider>,
		);

		expect(host.textContent).toContain("기본값 · 꺼짐 · 1개 채널에서 켜짐");
		await act(async () => switchByLabel("항공편 조회 서버 기본값").click());
		expect(document.body.textContent).toContain("기본값을 따르는 2개 채널에서 켜져요.");
		expect(document.body.textContent).toContain("따로 정해 둔 채널 중 1개는 기본값과 같아져서 정리돼요.");

		await act(async () => buttonByText("켜짐으로 바꾸기")!.click());
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(bodyOf(0)).toEqual({ flightEnabled: true, flightEnabledChannelIds: [], flightDisabledChannelIds: [] });

		await act(async () => buttonByText("채널별 기능 열기")!.click());
		expect(selectTab).toHaveBeenCalledWith("channel-features");
	});

	it("counts deleted channels apart in the confirm dialog", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, quoteEnabled: true, quoteEnabledChannelIds: [], quoteDisabledChannelIds: ["101", "gone"] };
		await render(<ChatToolsSettings guildId="g" />);

		expect(host.textContent).toContain("기본값 · 켜짐 · 1개 채널에서 꺼짐");
		await act(async () => switchByLabel("메시지 인용 서버 기본값").click());
		const dialog = document.body.textContent ?? "";
		expect(dialog).toContain("따로 정해 둔 채널 중 1개는 기본값과 같아져서 정리돼요.");
		expect(dialog).toContain("지워진 채널에 남아 있던 값 1개도 정리돼요.");

		await act(async () => buttonByText("꺼짐으로 바꾸기")!.click());
		expect(bodyOf(0)).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: [], quoteDisabledChannelIds: [] });
	});

	it("keeps embedFix site chips as draft, writes suppressOriginal immediately, and nests translation in a single advanced section", async () => {
		remote.settings = { ...GUILD_SETTINGS_DEFAULTS, embedFixEnabled: true, embedFixSites: ["x"], embedFixSuppressOriginal: false };
		await render(<ChatToolsSettings guildId="g" />);

		const siteButtons = host.querySelectorAll<HTMLButtonElement>('[aria-label="복구할 사이트"] button');
		expect(siteButtons.length).toBe(7);

		await act(async () => siteButtons[1]!.click());
		expect(fetchMock).not.toHaveBeenCalled();

		const suppressSwitch = switchByLabel("원본 임베드 숨기기");
		await act(async () => suppressSwitch.click());

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(bodyOf(0)).toEqual({ embedFixSuppressOriginal: true });
		expect(host.textContent).toContain("고급");
		expect(host.textContent).not.toContain("카운팅");
	});
});
