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

const onboardingState = vi.hoisted(() => ({ intents: [] as string[], dismissed: true }));

vi.mock("@/hooks/use-server-onboarding", () => ({
	useServerOnboarding: () => ({
		data: { intents: onboardingState.intents, dismissed: onboardingState.dismissed, botPresent: true },
		error: null,
		isLoading: false,
		reload: vi.fn(),
		saveIntents: vi.fn(),
		dismiss: vi.fn(),
	}),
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
			channels: { panelChannelId: CH_GENERAL, voiceChannelId: null, hasDjRole: false },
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
			security: { spam: false, invites: false, trap: false, verify: false },
			jtc: { enabled: false, markerChannelId: null },
			counting: { enabled: false, channelId: null },
			customCommands: { count: 0 },
			scheduledMessages: { active: 0 },
			giveaways: { running: 0 },
			ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
			emojiEnlarge: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
			quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			commandChannels: { music: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 }, other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 } },
			embedFix: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 7 },
			flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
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
			"AI와 TTS",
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

	it("스위치는 묶음 머리에만 있고, 보안 행은 다른 기능처럼 사용 버튼을 써요", async () => {
		summaryState.current = makeSummary();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={vi.fn()} />));

		expect(host.querySelectorAll('li [role="switch"]')).toHaveLength(0);
		expect(host.querySelector('li button[aria-label="보안 끄기"]')?.textContent).toBe("사용 중");
		expect(Array.from(host.querySelectorAll('[role="switch"]')).map((el) => el.getAttribute("aria-label"))).toEqual([
			"음악 모듈",
			"커뮤니티 모듈",
			"AI와 TTS 모듈",
			"유틸 모듈",
			"놀이 모듈",
		]);

		const goodbyeRow = Array.from(host.querySelectorAll("li")).find((li) => li.textContent?.includes("작별 메시지"))!;
		expect(goodbyeRow.textContent).toContain("꺼짐");
	});

	it("보안 행의 사용 버튼은 모듈을 끄고, 행을 누르면 설정을 열어요", async () => {
		summaryState.current = makeSummary({ features: { security: { spam: true, invites: false, trap: false, verify: true } } });
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ disabledModules: ["security"] }) });
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const row = host.querySelector('button[aria-label="보안 끄기"]')!.closest("li")!;
		expect(row.textContent).toContain("새 멤버 인증, 도배 차단");
		await act(async () => row.querySelector<HTMLElement>('button[aria-label="보안 끄기"]')!.click());
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ disabledModules: ["security"] });
		expect(onSelect).not.toHaveBeenCalled();
		expect(row.querySelector('button[aria-label="보안 켜기"]')?.textContent).toBe("사용");
		await act(async () => row.querySelector<HTMLElement>("button")!.click());
		expect(onSelect).toHaveBeenCalledWith("security");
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
		expect(utilitySection.querySelector('[role="switch"][aria-label="유틸 모듈"]')?.getAttribute("aria-checked")).toBe("false");
		expect(utilitySection.querySelector("ul")?.className).toContain("opacity-60");

		const quoteButton = Array.from(utilitySection.querySelectorAll("button")).find((btn) =>
			btn.textContent?.includes("메시지 인용"),
		)!;
		await act(async () => quoteButton.click());
		expect(onSelect).toHaveBeenCalledWith("quote");
	});

	it("요약 항목이 null인 실패 행은 불러오기 실패를 보이지만 행 진입은 열려 있어요", async () => {
		summaryState.current = makeSummary({
			features: {
				ticket: null,
				social: null,
			},
		});
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const ticketRow = Array.from(host.querySelectorAll("li")).find((li) => li.textContent?.includes("티켓"))!;
		expect(ticketRow.textContent).toContain("상태를 불러오지 못했어요");

		await act(async () => ticketRow.querySelector<HTMLButtonElement>("button")!.click());
		expect(onSelect).toHaveBeenCalledWith("ticket");
	});

	it("모듈 쓰기에 실패하면 이전 상태로 롤백하고 오류 토스트를 띄워요", async () => {
		summaryState.current = makeSummary();
		fetchMock.mockResolvedValue({
			ok: false,
			status: 500,
			json: async () => ({ error: "서버 오류가 발생했어요." }),
		});
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		const communitySwitch = getSwitch("커뮤니티 모듈")!;
		await act(async () => communitySwitch.click());

		expect(communitySwitch.getAttribute("aria-checked")).toBe("true");
		expect(notify.notifyApiError).toHaveBeenCalledOnce();
		expect(notify.notifyUndoable).not.toHaveBeenCalled();
	});
	it("채팅 기능의 사용 버튼은 서버 기본값을 바꾸고, 그 기본값과 같아진 채널 예외만 지워요", async () => {
		summaryState.current = makeSummary({ features: { quote: { enabled: false, enabledChannelCount: 1, disabledChannelCount: 0 } } });
		fetchMock
			.mockResolvedValueOnce({ ok: true, json: async () => ({ quoteEnabled: false, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: [] }) })
			.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={vi.fn()} />));

		const quoteRow = Array.from(host.querySelectorAll("li")).find((li) => li.textContent?.includes("메시지 인용"))!;
		const button = quoteRow.querySelector<HTMLButtonElement>('button[aria-label="메시지 인용 켜기"]')!;
		expect(button.textContent).toBe("사용");

		await act(async () => button.click());

		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/servers/guild-1/settings", { cache: "no-store" });
		expect(fetchMock).toHaveBeenNthCalledWith(
			2,
			"/api/servers/guild-1/settings",
			expect.objectContaining({
				method: "PUT",
				body: JSON.stringify({ quoteEnabled: true, quoteEnabledChannelIds: [], quoteDisabledChannelIds: [] }),
			}),
		);
		expect(button.textContent).toBe("사용 중");
		expect(notify.notifyUndoable).toHaveBeenCalledOnce();
	});

	it("AI 채팅은 꺼진 채널 예외를 지우며 기본값을 꺼요", async () => {
		summaryState.current = makeSummary({ features: { ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 1 } } });
		fetchMock
			.mockResolvedValueOnce({ ok: true, json: async () => ({ enabled: true, enabledChannelIds: [], disabledChannelIds: ["102"], model: "x" }) })
			.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={vi.fn()} />));

		await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="AI 채팅 끄기"]')!.click());

		expect(fetchMock).toHaveBeenNthCalledWith(
			2,
			"/api/servers/guild-1/ai",
			expect.objectContaining({ method: "PUT", body: JSON.stringify({ enabled: false, enabledChannelIds: [], disabledChannelIds: [] }) }),
		);
	});

	it("되돌리면 지워졌던 채널 예외가 돌아오고 그 사이 바꾼 예외는 남아요", async () => {
		summaryState.current = makeSummary({ features: { quote: { enabled: false, enabledChannelCount: 1, disabledChannelCount: 0 } } });
		fetchMock
			.mockResolvedValueOnce({ ok: true, json: async () => ({ quoteEnabled: false, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: [] }) })
			.mockResolvedValueOnce({ ok: true, json: async () => ({}) })
			.mockResolvedValueOnce({ ok: true, json: async () => ({ quoteEnabled: true, quoteEnabledChannelIds: [], quoteDisabledChannelIds: ["102"] }) })
			.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={vi.fn()} />));
		await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="메시지 인용 켜기"]')!.click());

		const undo = notify.notifyUndoable.mock.calls[0]![2] as () => void;
		await act(async () => undo());

		expect(fetchMock).toHaveBeenLastCalledWith(
			"/api/servers/guild-1/settings",
			expect.objectContaining({
				method: "PUT",
				body: JSON.stringify({ quoteEnabled: false, quoteEnabledChannelIds: ["101"], quoteDisabledChannelIds: ["102"] }),
			}),
		);
		expect(notify.notifySaved).toHaveBeenCalledWith("되돌렸어요.", null);
	});

	it.each([
		["환영 메시지", "/greeting", { welcome: null, goodbye: null }],
		["AI 채팅", "/ai", { enabled: true, enabledChannelIds: [], disabledChannelIds: [] }],
		["이모지 확대", "/settings", { emojiEnlargeEnabled: true, emojiEnlargeEnabledChannelIds: [], emojiEnlargeDisabledChannelIds: [] }],
	])("%s 끄기는 설정 화면이 쓰는 %s를 다시 불러와요", async (label, path, stored) => {
		summaryState.current = makeSummary();
		fetchMock.mockResolvedValue({ ok: true, json: async () => stored });
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={vi.fn()} />));

		await act(async () => host.querySelector<HTMLButtonElement>(`button[aria-label="${label} 끄기"]`)!.click());

		expect(globalMutate.mock.calls.map(([key]) => key)).toEqual([`/api/servers/guild-1${path}`]);
	});

	it("사이트를 고르지 않은 임베드 복구는 켜는 대신 설정 화면을 열어요", async () => {
		summaryState.current = makeSummary({ features: { embedFix: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 0 } } });
		const onSelect = vi.fn();
		await act(async () => root.render(<FeatureList guildId="guild-1" onSelect={onSelect} />));

		await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="임베드 복구 설정 열기"]')!.click());

		expect(onSelect).toHaveBeenCalledWith("embed-fix");
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
