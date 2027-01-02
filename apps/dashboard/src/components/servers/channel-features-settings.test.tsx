// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { STARBOARD_SETTINGS_DEFAULTS, type StarboardSettings } from "@sirubot/utils/starboard";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GUILD_SETTINGS_DEFAULTS, type GuildSettings } from "@/lib/schemas";
import type { AiPolicy } from "@/types/settings";

import { ChannelFeaturesSettings } from "./channel-features-settings";

const CHANNELS = [
	{ id: "c1", name: "일반", type: 4, parentId: null, position: 0 },
	{ id: "101", name: "잡담", type: 0, parentId: "c1", position: 0 },
	{ id: "102", name: "메모", type: 0, parentId: "c1", position: 1 },
	{ id: "103", name: "규칙", type: 0, parentId: null, position: 0 },
	{ id: "104", name: "라운지", type: 2, parentId: "c1", position: 2 },
];

const remote = vi.hoisted(() => ({ settings: null as GuildSettings | null, policy: null as AiPolicy | null, starboard: null as StarboardSettings | null, wide: true }));
vi.mock("@/lib/swr", () => ({
	createApiFetcher: () => vi.fn(),
	fetchWithSessionRetry: (url: string, init: RequestInit) => fetch(url, init),
	useGuildResource: (_guildId: string, path: string) => {
		const base = { error: undefined, isLoading: false, mutate: vi.fn(), redirectToLogin: vi.fn(), guildUrl: `/api/servers/g${path}` };
		if (path === "/settings") return { ...base, data: remote.settings };
		if (path === "/ai") return { ...base, data: remote.policy };
		if (path === "/starboard") return { ...base, data: remote.starboard };
		return { ...base, data: { channels: CHANNELS } };
	},
}));
const notify = vi.hoisted(() => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));
vi.mock("@/lib/notify", () => notify);
vi.mock("@/hooks/use-window-class", () => ({ useMinWidth: () => remote.wide }));

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
	fetchMock = vi.fn(async (url: string, init: RequestInit) => {
		const body = JSON.parse(init.body as string) as object;
		const current = url.endsWith("/ai") ? remote.policy : remote.settings;
		return new Response(JSON.stringify({ ...current, ...body }), { status: 200 });
	});
	vi.stubGlobal("fetch", fetchMock);
	notify.notifyUndoable.mockReset();
	remote.wide = true;
	remote.settings = {
		...GUILD_SETTINGS_DEFAULTS,
		emojiEnlargeEnabled: true,
		quoteEnabled: false,
		quoteEnabledChannelIds: ["102"],
		embedFixEnabled: true,
		embedFixDisabledChannelIds: ["102"],
	};
	remote.policy = { enabled: true, enabledChannelIds: [], disabledChannelIds: [], historyCount: 0 };
	remote.starboard = STARBOARD_SETTINGS_DEFAULTS;
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

const channelButtons = () => [...host.querySelectorAll<HTMLButtonElement>('nav[aria-label="채널 목록"] button')].filter((button) => button.textContent !== "여러 개");
const channelButton = (name: string) => channelButtons().find((button) => button.textContent?.includes(name))!;
const buttonNamed = (text: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === text)!;
const checkbox = (label: string) => host.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${label}"]`)!;
const switchFor = (label: string) => host.querySelector<HTMLElement>(`[role="switch"][aria-label="${label}"]`)!;
const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call]![1].body as string) as Record<string, unknown>;

describe("ChannelFeaturesSettings", () => {
	it("lists text channels by category and marks how many features differ", async () => {
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));

		expect(channelButtons().map((button) => button.textContent)).toEqual(["규칙", "잡담", "메모2개 다름"]);
		expect(host.textContent).not.toContain("라운지");
		// Two panes with nothing picked show a placeholder, not the first channel.
		expect(host.querySelector('[role="switch"]')).toBeNull();
		expect(host.textContent).toContain("채널을 골라 주세요");

		await act(async () => channelButton("규칙").click());
		expect(channelButton("규칙").getAttribute("aria-current")).toBe("true");
	});

	it("hides starboard until a starboard channel is set, then turns it back on for an ignored channel", async () => {
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => channelButton("메모").click());
		expect(switchFor("#메모에서 스타보드")).toBeNull();

		await act(async () => root.unmount());
		root = createRoot(host);
		remote.starboard = { ...STARBOARD_SETTINGS_DEFAULTS, channelId: "999", ignoredChannelIds: ["102"] };
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => channelButton("메모").click());
		expect(switchFor("#메모에서 스타보드").getAttribute("aria-checked")).toBe("false");

		await act(async () => switchFor("#메모에서 스타보드").click());
		expect(fetchMock.mock.calls[0]![0]).toBe("/api/servers/g/starboard");
		expect(bodyOf(0)).toEqual({ ignoredChannelIds: [] });
	});

	it("shows each feature for the picked channel and turns AI off for that channel only", async () => {
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => channelButton("메모").click());

		expect(host.textContent).toContain("일반 · 기본값과 다른 기능 2개");
		expect(switchFor("#메모에서 메시지 인용").getAttribute("aria-checked")).toBe("true");
		expect(switchFor("#메모에서 항공편 조회").getAttribute("aria-checked")).toBe("false");
		expect(host.textContent).toContain("이 채널만 켜짐");

		await act(async () => switchFor("#메모에서 항공편 조회").click());
		expect(fetchMock.mock.calls[0]![0]).toBe("/api/servers/g/settings");
		expect(bodyOf(0)).toEqual({ flightEnabled: false, flightEnabledChannelIds: ["102"], flightDisabledChannelIds: [] });

		await act(async () => switchFor("#메모에서 AI 채팅").click());
		expect(fetchMock.mock.calls[1]![0]).toBe("/api/servers/g/ai");
		expect(bodyOf(1)).toEqual({ enabled: true, enabledChannelIds: [], disabledChannelIds: ["102"] });
		expect(notify.notifyUndoable).toHaveBeenCalledWith("channel-feature:ai:102", "#메모에서 AI 채팅을(를) 껐어요.", expect.any(Function));
	});

	it("puts a channel back on the default with one button", async () => {
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => channelButton("메모").click());

		const embedRow = [...host.querySelectorAll("li")].find((row) => row.textContent?.includes("임베드 복구"))!;
		await act(async () => [...embedRow.querySelectorAll("button")].find((button) => button.textContent === "기본값으로")!.click());
		expect(fetchMock.mock.calls[0]![0]).toBe("/api/servers/g/settings");
		expect(bodyOf(0)).toEqual({ embedFixEnabled: true, embedFixEnabledChannelIds: [], embedFixDisabledChannelIds: [] });
		expect(notify.notifyUndoable).toHaveBeenCalledWith("channel-feature:embedFix:102", "#메모에서 임베드 복구 기본값(켜짐)으로 되돌렸어요.", expect.any(Function));
	});

	it("keeps the picked channel open while the search changes the list", async () => {
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => channelButton("규칙").click());
		expect(host.querySelector("h3")?.textContent).toContain("규칙");

		const search = host.querySelector<HTMLInputElement>('input[aria-label="채널 검색"]')!;
		const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
		await act(async () => {
			setValue.call(search, "메모");
			search.dispatchEvent(new Event("input", { bubbles: true }));
		});
		expect(channelButtons().map((button) => button.textContent)).toEqual(["메모2개 다름"]);
		expect(host.querySelector("h3")?.textContent).toContain("규칙");

		await act(async () => {
			setValue.call(search, "없는채널");
			search.dispatchEvent(new Event("input", { bubbles: true }));
		});
		expect(host.textContent).toContain("맞는 채널이 없어요.");
		expect(host.querySelector("h3")?.textContent).toContain("규칙");
	});

	it("locks a feature whose module is off", async () => {
		remote.settings = { ...remote.settings!, disabledModules: ["utility"] };
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => channelButton("규칙").click());

		expect(switchFor("#규칙에서 이모지 확대").hasAttribute("data-disabled") || switchFor("#규칙에서 이모지 확대").getAttribute("aria-disabled") === "true").toBe(true);
		expect(host.textContent).toContain("모듈이 꺼져 있어서 동작하지 않아요");
		expect(switchFor("#규칙에서 AI 채팅").getAttribute("aria-disabled")).not.toBe("true");
	});

	it("shows the list first on narrow screens and goes back from a channel", async () => {
		remote.wide = false;
		const listPane = () => host.querySelector('aside[aria-label="채널 목록"]')!;
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		expect(host.querySelector('[role="switch"]')).toBeNull();
		expect(host.textContent).not.toContain("채널을 골라 주세요");

		await act(async () => channelButton("잡담").click());
		expect(listPane().className).toContain("max-large:hidden");
		expect(switchFor("#잡담에서 AI 채팅")).not.toBeNull();

		await act(async () => buttonNamed("채널 목록").click());
		expect(listPane().className).not.toContain("max-large:hidden");
		expect(host.querySelector('[role="switch"]')).toBeNull();
	});

	it("changes one feature for several channels in one save, picking a whole category", async () => {
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => buttonNamed("여러 개").click());
		await act(async () => checkbox("일반 채널 모두 고르기").click());
		await act(async () => checkbox("#규칙 고르기").click());

		expect(host.textContent).toContain("3개 골랐어요");
		expect(host.querySelector("h3")?.textContent).toBe("채널 3개 한 번에 바꾸기");
		const quoteRow = [...host.querySelectorAll("li")].find((row) => row.textContent?.includes("메시지 인용"))!;
		expect(quoteRow.textContent).toContain("켜짐 1 · 꺼짐 2 · 예외 1");

		await act(async () => [...quoteRow.querySelectorAll("button")].find((button) => button.textContent === "켜기")!.click());
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(bodyOf(0)).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: ["103", "101", "102"], quoteDisabledChannelIds: [] });
		expect(notify.notifyUndoable).toHaveBeenCalledWith("channel-bulk:quote", "채널 3개에서 메시지 인용을(를) 켰어요.", expect.any(Function));
	});

	const undoOf = (call: number) => notify.notifyUndoable.mock.calls[call]![2] as () => void;
	const rerender = () => act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));

	it("undoes only its own channel after another channel was changed", async () => {
		await rerender();
		await act(async () => channelButton("잡담").click());
		await act(async () => switchFor("#잡담에서 AI 채팅").click());
		remote.policy = { ...remote.policy!, disabledChannelIds: ["101"] };
		await rerender();
		await act(async () => channelButton("메모").click());
		await act(async () => switchFor("#메모에서 AI 채팅").click());
		remote.policy = { ...remote.policy!, disabledChannelIds: ["101", "102"] };
		await rerender();

		await act(async () => undoOf(0)());
		expect(bodyOf(2)).toEqual({ enabled: true, enabledChannelIds: [], disabledChannelIds: ["102"] });
	});

	it("undoes a bulk change without touching other channels or the default", async () => {
		await rerender();
		await act(async () => buttonNamed("여러 개").click());
		await act(async () => checkbox("일반 채널 모두 고르기").click());
		const quoteRow = [...host.querySelectorAll("li")].find((row) => row.textContent?.includes("메시지 인용"))!;
		await act(async () => [...quoteRow.querySelectorAll("button")].find((button) => button.textContent === "켜기")!.click());
		remote.settings = { ...remote.settings!, quoteEnabledChannelIds: ["101", "102", "103"] };
		await rerender();

		await act(async () => undoOf(0)());
		expect(bodyOf(1)).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: ["103", "102"], quoteDisabledChannelIds: [] });
	});

	it("opens the bulk change from the list on narrow screens", async () => {
		remote.wide = false;
		await act(async () => root.render(<ChannelFeaturesSettings guildId="g" />));
		await act(async () => buttonNamed("여러 개").click());
		expect(buttonNamed("한 번에 바꾸기").disabled).toBe(true);

		await act(async () => checkbox("#잡담 고르기").click());
		await act(async () => buttonNamed("한 번에 바꾸기").click());
		expect(host.querySelector('aside[aria-label="채널 목록"]')!.className).toContain("max-large:hidden");
		expect(host.querySelector("h3")?.textContent).toBe("채널 1개 한 번에 바꾸기");
	});
});
