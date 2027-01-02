// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDockSearch } from "@/components/navbar/dock-menu";
import { useNavGroupsStore } from "@/store/use-nav-groups-store";

import { FeaturePageHeader } from "./feature-page-header";
import { ServerDashboard } from "./server-dashboard";
import { hasUnsavedSettings,SaveBar } from "./settings-shared";
import { requestGuardedNavigate } from "./unsaved-navigation-guard";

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

const musicFixture = vi.hoisted(() => ({ mounts: 0, dirty: false }));

vi.mock("next/navigation", () => ({
	useRouter: () => nav.router,
	usePathname: () => "/servers/guild-1",
	useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("next-auth/react", () => ({
	useSession: () => ({ data: null, status: "unauthenticated" }),
	signOut: vi.fn(),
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
				musicFixture.mounts += 1;
				return (
					<div>
						<FeaturePageHeader title="음악 재생" />
						{musicFixture.dirty && (
							<SaveBar dirty={musicFixture.mounts <= 1} saving={false} active onSave={() => Promise.resolve(true)} />
						)}
					</div>
				);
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
	musicFixture.mounts = 0;
	musicFixture.dirty = false;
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
	it("기본 탭으로 기능 목록(home)을 렌더하고, 사이드바는 모든 분야를 제목 아래에 펼쳐 보여요", async () => {
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		expect(host.querySelector('[data-testid="feature-list"]')).not.toBeNull();
		const sidebar = host.querySelector('nav[aria-label="서버 설정 기능"]');
		expect(sidebar?.querySelectorAll("button[aria-expanded]").length).toBe(0);
		expect(sidebar?.textContent).toContain("기능 목록");
		expect(sidebar?.textContent).toContain("음악 재생");
		expect(sidebar?.textContent).toContain("티켓");
		expect(nav.replace).not.toHaveBeenCalled();
	});

	it("사이드바에서 다른 분야의 기능을 누르면 그 탭으로 가요", async () => {
		nav.search = "tab=ticket";
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		const sidebar = host.querySelector('nav[aria-label="서버 설정 기능"]');
		const itemFor = (label: string) =>
			[...(sidebar?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((button) => button.textContent === label);
		expect(itemFor("티켓")?.getAttribute("aria-current")).toBe("true");

		await act(async () => itemFor("음악 재생")?.click());

		expect(itemFor("음악 재생")?.getAttribute("aria-current")).toBe("true");
		expect(itemFor("티켓")?.getAttribute("aria-current")).toBeNull();
		expect(nav.push).toHaveBeenCalledWith("/servers/guild-1?tab=music", { scroll: false });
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
		expect(list?.className).not.toContain("sticky");
		expect(list?.nextElementSibling?.className).not.toContain("sticky");
		expect(list?.querySelector('nav[aria-label="서버 설정 기능"]')).not.toBeNull();

		const trigger = host.querySelector<HTMLButtonElement>('#navbar-menu-slot button[aria-label="기능 메뉴 열기"]');
		expect(trigger?.className).toContain("expanded:hidden");
		expect(trigger?.className).not.toMatch(/(^|\s)lg:/);

		await act(async () => trigger!.click());
		expect(document.querySelector('[role="dialog"] nav[aria-label="서버 설정 기능"]')).not.toBeNull();
	});

	it("모바일 독의 서버 탭을 검색으로 바꾸도록 등록해요", async () => {
		nav.search = "tab=music";
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		expect(useDockSearch.getState().active).toBe(true);
	});

	it("같은 페이지(?tab=) 이동을 '저장하지 않고 이동'으로 나가면 더러운 탭의 초안이 패널 리셋으로 없어져요", async () => {
		nav.search = "tab=music";
		musicFixture.dirty = true;
		window.history.replaceState(null, "", "/servers/guild-1?tab=music");
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		expect(musicFixture.mounts).toBe(1);
		expect(hasUnsavedSettings()).toBe(true);

		await act(async () => requestGuardedNavigate("/servers/guild-1?tab=channels"));
		expect(document.body.textContent).toContain("저장하지 않은 변경 사항");

		const discard = [...document.querySelectorAll("button")].find((button) => button.textContent === "저장하지 않고 이동")!;
		await act(async () => discard.click());
		expect(nav.push).toHaveBeenCalledWith("/servers/guild-1?tab=channels");
		expect(musicFixture.mounts).toBe(2);
		expect(hasUnsavedSettings()).toBe(false);
	});
});
