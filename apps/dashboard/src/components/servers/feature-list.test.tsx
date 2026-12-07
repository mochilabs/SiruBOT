// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerSummary } from "@/lib/server-summary-schema";
import type { DiscordChannelSummary } from "@/types/discord";

import { FeatureList } from "./feature-list";

const notify = vi.hoisted(() => ({
	notifyUndoable: vi.fn(),
	notifySaved: vi.fn(),
	notifyApiError: vi.fn(),
}));
vi.mock("@/lib/notify", () => notify);

const routerPush = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: routerPush, replace: vi.fn() }),
	usePathname: () => "/servers/guild-1",
}));

const globalMutate = vi.hoisted(() => vi.fn());
vi.mock("swr", () => ({
	useSWRConfig: () => ({ mutate: globalMutate }),
}));

const summaryState = vi.hoisted(() => ({
	current: null as ServerSummary | null,
	reload: vi.fn(),
	channels: null as DiscordChannelSummary[] | null,
}));

vi.mock("@/hooks/use-server-summary", () => ({
	useServerSummary: () => {
		const [data, setData] = useState<ServerSummary | null>(() => summaryState.current);
		return {
			data,
			error: null,
			isLoading: false,
			patch: (updater: (prev: ServerSummary) => ServerSummary) => {
				setData((prev) => (prev ? updater(prev) : prev));
			},
			reload: summaryState.reload,
		};
	},
}));

vi.mock("@/hooks/use-guild-settings", () => ({
	useGuildChannels: () => ({
		channels: summaryState.channels,
		isLoading: false,
		error: null,
		reload: vi.fn(),
	}),
}));

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/swr", () => ({
	fetchWithSessionRetry: fetchMock,
}));

const CH_GENERAL = "100000000000000001";
const CH_WELCOME = "100000000000000003";
const CH_TICKET = "100000000000000004";
const CH_STARBOARD = "100000000000000005";

function makeSummary(
	overrides: { disabledModules?: string[]; features?: Partial<ServerSummary["features"]> } = {},
): ServerSummary {
	return {
		disabledModules: overrides.disabledModules ?? [],
		features: {
			channels: { textChannelId: CH_GENERAL, voiceChannelId: null, inputPlay: false, hasDjRole: false },
			social: { total: 2, needsAttention: 0 },
			profile: { themePreset: "pink" },
			assets: { count: 1 },
			music: { volume: 10, repeat: "off", related: false },
			welcome: { enabled: true, channelId: CH_WELCOME, useImage: true },
			goodbye: { enabled: false, channelId: null, useImage: false },
			birthday: { enabled: false, channelId: null, sendTime: "09:00" },
			rolePanels: { count: 1 },
			ticket: { enabled: false, panelChannelId: CH_TICKET, posted: false, openCount: 0 },
			starboard: { channelId: null, emoji: "⭐", threshold: 3 },
			jtc: { enabled: false, markerChannelId: null },
			counting: { enabled: false, channelId: null },
			customCommands: { count: 0 },
			scheduledMessages: { active: 0 },
			giveaways: { running: 0 },
			ai: { mode: "all", channelCount: 0 },
			emojiEnlarge: { mode: "all", channelCount: 0 },
			quote: { mode: "off", channelCount: 0 },
			embedFix: { mode: "all", channelCount: 0, siteCount: 7 },
			...overrides.features,
		},
	};
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	Object.values(notify).forEach((fn) => fn.mockReset());
	routerPush.mockReset();
	globalMutate.mockReset();
	summaryState.reload.mockReset();
	fetchMock.mockReset();
	summaryState.channels = [
		{ id: CH_GENERAL, name: "일반", type: 0, parentId: null, position: 0 },
		{ id: CH_WELCOME, name: "환영", type: 0, parentId: null, position: 1 },
		{ id: CH_TICKET, name: "문의", type: 0, parentId: null, position: 2 },
		{ id: CH_STARBOARD, name: "명예의-전당", type: 0, parentId: null, position: 3 },
	];
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

const getSwitch = (label: string) => host.querySelector<HTMLElement>(`[role="switch"][aria-label="${label}"]`);

describe("FeatureList", () => {
	it("묶음 순서를 지키고 관리를 숨기며 놀이는 머리 스위치와 설명만 보여요", async () => {
		summaryState.current = makeSummary();
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const sections = Array.from(host.querySelectorAll<HTMLElement>("section[aria-label]"));
		expect(sections.map((el) => el.getAttribute("aria-label"))).toEqual([
			"기본",
			"음악",
			"커뮤니티",
			"AI·TTS",
			"유틸",
			"놀이",
		]);
		expect(host.querySelector('section[aria-label="관리"]')).toBeNull();

		const funSection = host.querySelector<HTMLElement>('section[aria-label="놀이"]')!;
		expect(funSection.querySelector('[role="switch"][aria-label="놀이 모듈"]')).not.toBeNull();
		expect(funSection.querySelectorAll("li")).toHaveLength(0);
		expect(funSection.textContent).toContain("주사위, 가위바위보, 숫자 맞히기, 오늘의 운세");

		const playerLink = host.querySelector<HTMLAnchorElement>('a[href="/player/guild-1"]');
		expect(playerLink).not.toBeNull();
		expect(playerLink?.textContent).toContain("플레이어 열기");
	});

	it("행 스위치로 기능을 바로 켜고 되돌리기 토스트를 띄워요", async () => {
		summaryState.current = makeSummary();
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ enabled: true }) });
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const ticketSwitch = getSwitch("티켓 켜기")!;
		expect(ticketSwitch.getAttribute("aria-checked")).toBe("false");

		await act(async () => ticketSwitch.click());

		expect(ticketSwitch.getAttribute("aria-checked")).toBe("true");
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/servers/guild-1/ticket",
			expect.objectContaining({
				method: "PUT",
				body: JSON.stringify({ enabled: true }),
			}),
		);
		expect(notify.notifyUndoable).toHaveBeenCalledWith("list:ticket", "티켓을 켰어요.", expect.any(Function));
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("묶음 머리 스위치로 모듈을 끄면 꺼짐 표시와 opacity-60이 적용되고 행은 계속 열려요", async () => {
		summaryState.current = makeSummary();
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ disabledModules: ["utility"] }) });
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const utilitySwitch = getSwitch("유틸 모듈")!;
		expect(utilitySwitch.getAttribute("aria-checked")).toBe("true");

		await act(async () => utilitySwitch.click());

		expect(utilitySwitch.getAttribute("aria-checked")).toBe("false");
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/servers/guild-1/settings",
			expect.objectContaining({
				method: "PUT",
				body: JSON.stringify({ disabledModules: ["utility"] }),
			}),
		);

		const utilitySection = host.querySelector<HTMLElement>('section[aria-label="유틸"]')!;
		expect(utilitySection.textContent).toContain("꺼짐");
		expect(utilitySection.querySelector("ul")?.className).toContain("opacity-60");

		const quoteButton = Array.from(utilitySection.querySelectorAll("button")).find((btn) =>
			btn.textContent?.includes("메시지 인용"),
		)!;
		await act(async () => quoteButton.click());
		expect(onSelect).toHaveBeenCalledWith("quote");
	});

	it("필수 값이 없는 기능을 켜려 하면 API를 부르지 않고 대기 중 켜기(enable: true)로 이동해요", async () => {
		summaryState.current = makeSummary({
			features: {
				starboard: { channelId: null, emoji: "⭐", threshold: 3 },
				goodbye: { enabled: false, channelId: null, useImage: false },
				jtc: { enabled: false, markerChannelId: null },
				counting: { enabled: false, channelId: null },
			},
		});
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		await act(async () => getSwitch("스타보드 켜기")!.click());
		await act(async () => getSwitch("작별 메시지 켜기")!.click());
		await act(async () => getSwitch("임시 음성 켜기")!.click());
		await act(async () => getSwitch("카운팅 켜기")!.click());

		expect(fetchMock).not.toHaveBeenCalled();
		expect(onSelect).toHaveBeenNthCalledWith(1, "starboard", { enable: true });
		expect(onSelect).toHaveBeenNthCalledWith(2, "goodbye", { enable: true });
		expect(onSelect).toHaveBeenNthCalledWith(3, "jtc", { enable: true });
		expect(onSelect).toHaveBeenNthCalledWith(4, "counting", { enable: true });
	});

	it("요약 항목이 null인 실패 행은 불러오지 못했어요를 보이고 스위치를 잠그지만 행 진입은 열려 있어요", async () => {
		summaryState.current = makeSummary({
			features: {
				ticket: null,
				social: null,
			},
		});
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const ticketSwitch = getSwitch("티켓 켜기")!;
		expect(
			ticketSwitch.hasAttribute("disabled") ||
				ticketSwitch.getAttribute("aria-disabled") === "true" ||
				ticketSwitch.getAttribute("data-disabled") !== null,
		).toBe(true);

		const ticketRow = ticketSwitch.closest("li")!;
		expect(ticketRow.textContent).toContain("불러오지 못했어요");

		await act(async () => ticketSwitch.click());
		expect(fetchMock).not.toHaveBeenCalled();

		const ticketButton = ticketRow.querySelector<HTMLButtonElement>("button")!;
		await act(async () => ticketButton.click());
		expect(onSelect).toHaveBeenCalledWith("ticket");
	});

	it("스타보드를 껐다가 되돌리면 이전 채널 ID를 복원해요", async () => {
		summaryState.current = makeSummary({
			features: {
				starboard: { channelId: CH_STARBOARD, emoji: "⭐", threshold: 5 },
			},
		});
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const starboardSwitch = getSwitch("스타보드 켜기")!;
		expect(starboardSwitch.getAttribute("aria-checked")).toBe("true");

		await act(async () => starboardSwitch.click());
		expect(starboardSwitch.getAttribute("aria-checked")).toBe("false");
		expect(fetchMock).toHaveBeenNthCalledWith(
			1,
			"/api/servers/guild-1/starboard",
			expect.objectContaining({
				method: "PUT",
				body: JSON.stringify({ channelId: null }),
			}),
		);

		const undo = notify.notifyUndoable.mock.calls[0]![2] as () => void;
		await act(async () => undo());
		expect(starboardSwitch.getAttribute("aria-checked")).toBe("true");
		expect(fetchMock).toHaveBeenNthCalledWith(
			2,
			"/api/servers/guild-1/starboard",
			expect.objectContaining({
				method: "PUT",
				body: JSON.stringify({ channelId: CH_STARBOARD }),
			}),
		);
	});

	it("환영 메시지 스위치는 GET /greeting으로 최신 설정을 읽고 PATCH로 갱신해요", async () => {
		summaryState.current = makeSummary({
			features: {
				welcome: { enabled: true, channelId: CH_WELCOME, useImage: true },
			},
		});
		const savedWelcome = {
			enabled: true,
			channelId: CH_WELCOME,
			template: "어서 오세요!",
			useImage: true,
			layout: "container",
			accentColor: null,
			image: null,
		};
		fetchMock
			.mockResolvedValueOnce({ ok: true, json: async () => ({ welcome: savedWelcome, goodbye: null }) })
			.mockResolvedValueOnce({ ok: true, json: async () => ({ welcome: { ...savedWelcome, enabled: false }, goodbye: null }) });
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		await act(async () => getSwitch("환영 메시지 켜기")!.click());

		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/servers/guild-1/greeting", { cache: "no-store" });
		expect(fetchMock).toHaveBeenNthCalledWith(
			2,
			"/api/servers/guild-1/greeting",
			expect.objectContaining({
				method: "PATCH",
				body: JSON.stringify({ welcome: { ...savedWelcome, enabled: false } }),
			}),
		);
	});

	it("쓰기에 실패하면 이전 상태로 롤백하고 오류 토스트를 띄워요", async () => {
		summaryState.current = makeSummary();
		fetchMock.mockResolvedValue({
			ok: false,
			status: 500,
			json: async () => ({ error: "서버 오류가 발생했어요." }),
		});
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const ticketSwitch = getSwitch("티켓 켜기")!;
		await act(async () => ticketSwitch.click());

		expect(ticketSwitch.getAttribute("aria-checked")).toBe("false");
		expect(notify.notifyApiError).toHaveBeenCalledOnce();
		expect(notify.notifyUndoable).not.toHaveBeenCalled();
	});
});
