// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDockMenu } from "@/components/navbar/dock-menu";
import { useNavGroupsStore } from "@/store/use-nav-groups-store";

import { FeaturePageHeader } from "./feature-page-header";
import { ServerDashboard } from "./server-dashboard";

const nav = vi.hoisted(() => {
	const replace = vi.fn();
	const push = vi.fn();
	return {
		search: "",
		replace,
		push,
		router: { replace, push },
	};
});

const summaryMocks = vi.hoisted(() => ({
	reload: vi.fn(),
	lastEnabled: false,
}));

vi.mock("next/navigation", () => ({
	useRouter: () => nav.router,
	usePathname: () => "/servers/guild-1",
	useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("next/dynamic", () => ({
	default: (loader: () => Promise<unknown>) => {
		const source = loader.toString();
		if (source.includes("member-greeting-settings")) {
			return function MockGreetingSettings({ kind }: { kind: string }) {
				return <div data-testid={`greeting-${kind}`}>{kind}</div>;
			};
		}
		if (source.includes("music-settings")) {
			return function MockMusicSettings() {
				return <FeaturePageHeader title="음악 재생" description="설명" />;
			};
		}
		return function MockTab() {
			return <div data-testid="mock-tab" />;
		};
	},
}));

vi.mock("@/hooks/use-guild-settings", () => ({
	useGuildSettings: () => ({
		settings: { disabledModules: [] },
		saving: false,
		save: vi.fn(),
	}),
}));

vi.mock("@/hooks/use-server-summary", () => ({
	useServerSummary: (_guildId: string, enabled: boolean) => {
		summaryMocks.lastEnabled = enabled;
		return {
			data: null,
			error: null,
			isLoading: false,
			patch: vi.fn(),
			reload: summaryMocks.reload,
		};
	},
}));

vi.mock("./feature-list", () => ({
	FeatureList: ({ onSelect }: { onSelect: (key: string) => void }) => (
		<div data-testid="feature-list">
			<button type="button" onClick={() => onSelect("music")}>
				음악 열기
			</button>
		</div>
	),
}));

vi.mock("./unsaved-navigation-guard", () => ({
	UnsavedNavigationGuard: () => null,
}));

vi.mock("@/components/primitives/sidebar-indicator", () => ({
	SidebarIndicatorOverlay: () => null,
	useSidebarIndicator: () => ({ ready: false, top: 0, height: 0 }),
}));

let host: HTMLDivElement;
let root: Root;

const render = (node: ReactNode) => act(async () => root.render(node));

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
	nav.search = "";
	nav.replace.mockReset();
	nav.push.mockReset();
	summaryMocks.reload.mockReset();
	summaryMocks.lastEnabled = false;
	useNavGroupsStore.setState({ openGroups: [] });
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("ServerDashboard", () => {
	it("기본 탭으로 기능 목록(home)을 렌더하고 사이드바 그룹은 모두 접혀 있어요", async () => {
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		expect(host.querySelector('[data-testid="feature-list"]')).not.toBeNull();
		const sidebar = host.querySelector('nav[aria-label="서버 설정 기능"]');
		const toggles = [...(sidebar?.querySelectorAll("button[aria-expanded]") ?? [])];
		expect(toggles.length).toBeGreaterThan(0);
		expect(toggles.every((toggle) => toggle.getAttribute("aria-expanded") === "false")).toBe(true);
		expect(sidebar?.textContent).toContain("기능 목록");
		expect(sidebar?.textContent).not.toContain("티켓");
		expect(nav.replace).not.toHaveBeenCalled();
	});

	it("지금 탭이 든 그룹을 펼치고, 펼친 그룹은 다른 탭으로 가도 펼친 채로 둬요", async () => {
		nav.search = "tab=ticket";
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		const sidebar = host.querySelector('nav[aria-label="서버 설정 기능"]');
		const toggleFor = (title: string) =>
			[...(sidebar?.querySelectorAll<HTMLButtonElement>("button[aria-expanded]") ?? [])].find((button) =>
				button.textContent?.includes(title),
			);
		expect(toggleFor("커뮤니티")?.getAttribute("aria-expanded")).toBe("true");
		expect(toggleFor("음악")?.getAttribute("aria-expanded")).toBe("false");
		expect(sidebar?.textContent).toContain("티켓");
		expect(sidebar?.textContent).not.toContain("음악 재생");

		await act(async () => toggleFor("음악")?.click());

		expect(toggleFor("음악")?.getAttribute("aria-expanded")).toBe("true");
		expect(sidebar?.textContent).toContain("음악 재생");

		const musicItem = [...(sidebar?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
			(button) => button.textContent === "음악 재생",
		);
		await act(async () => musicItem?.click());

		expect(toggleFor("커뮤니티")?.getAttribute("aria-expanded")).toBe("true");
		expect(useNavGroupsStore.getState().openGroups).toEqual(["community", "music"]);
	});

	it("옛 별칭 탭(?tab=greeting)으로 들어오면 새 키(?tab=welcome)로 router.replace 해요", async () => {
		nav.search = "tab=greeting";
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		expect(host.querySelector('[data-testid="greeting-welcome"]')).not.toBeNull();
		expect(nav.replace).toHaveBeenCalledWith("/servers/guild-1?tab=welcome", { scroll: false });
	});

	it("기능 화면에서 기능 목록으로 돌아오면 summary.reload()를 호출해요", async () => {
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		const openMusic = Array.from(host.querySelectorAll("button")).find((btn) => btn.textContent === "음악 열기")!;
		await act(async () => openMusic.click());
		expect(summaryMocks.reload).not.toHaveBeenCalled();

		const backButton = Array.from(host.querySelectorAll("button")).find((btn) => btn.textContent?.includes("기능 목록"))!;
		await act(async () => backButton.click());
		expect(summaryMocks.reload).toHaveBeenCalledOnce();
	});

	it("840px(expanded)부터 목록 판이 보이고 드로어 트리거는 expanded에서 숨겨져요", async () => {
		nav.search = "tab=music";
		await render(<><div id="navbar-menu-slot" /><ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" /></>);

		const list = host.querySelector("aside");
		expect(list?.className).toContain("max-expanded:hidden");
		expect(list?.className).toContain("expanded:sticky");
		expect(list?.querySelector('nav[aria-label="서버 설정 기능"]')).not.toBeNull();

		const trigger = host.querySelector<HTMLButtonElement>('#navbar-menu-slot button[aria-label="기능 메뉴 열기"]');
		expect(trigger?.className).toContain("expanded:hidden");
		expect(trigger?.className).not.toMatch(/(^|\s)lg:/);

		await act(async () => trigger!.click());
		expect(document.querySelector('[role="dialog"] nav[aria-label="서버 설정 기능"]')).not.toBeNull();
	});

	it("모바일 독의 기능 탭이 같은 메뉴를 열도록 등록해요", async () => {
		nav.search = "tab=music";
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		const menu = useDockMenu.getState().menu;
		expect(menu?.label).toBe("기능 메뉴 열기");
		await act(async () => menu!.onOpen());
		expect(document.querySelector('[role="dialog"] nav[aria-label="서버 설정 기능"]')).not.toBeNull();
	});
});
