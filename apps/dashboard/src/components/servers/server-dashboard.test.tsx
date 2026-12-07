// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeaturePageHeader } from "./feature-page-header";
import type { InstantToggleBinding } from "./instant-switch";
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

const toggleMocks = vi.hoisted(() => ({
	onToggle: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => nav.router,
	usePathname: () => "/servers/guild-1",
	useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("next/dynamic", () => ({
	default: (loader: () => Promise<unknown>) => {
		const source = loader.toString();
		if (source.includes("starboard-settings")) {
			return function MockStarboardSettings() {
				const binding: InstantToggleBinding = {
					checked: false,
					pending: false,
					locked: false,
					onToggle: toggleMocks.onToggle,
				};
				return <FeaturePageHeader icon={<span aria-hidden />} title="스타보드" description="설명" toggle={binding} />;
			};
		}
		if (source.includes("member-greeting-settings")) {
			return function MockGreetingSettings({ kind }: { kind: string }) {
				return <div data-testid={`greeting-${kind}`}>{kind}</div>;
			};
		}
		if (source.includes("music-settings")) {
			return function MockMusicSettings() {
				return <FeaturePageHeader icon={<span aria-hidden />} title="음악 재생" description="설명" />;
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
	FeatureList: ({ onSelect }: { onSelect: (key: string, options?: { enable?: boolean }) => void }) => (
		<div data-testid="feature-list">
			<button type="button" onClick={() => onSelect("music")}>
				음악 열기
			</button>
			<button type="button" onClick={() => onSelect("starboard", { enable: true })}>
				스타보드 켜기 이동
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
	toggleMocks.onToggle.mockReset();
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
	it("기본 탭으로 기능 목록(home)을 렌더하고 사이드바 그룹 접힘 버튼이 없어요", async () => {
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		expect(host.querySelector('[data-testid="feature-list"]')).not.toBeNull();
		expect(host.querySelector('nav[aria-label="서버 설정 기능"] button[aria-expanded]')).toBeNull();
		expect(nav.replace).not.toHaveBeenCalled();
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

	it("FeatureList의 enable: true 이동은 ?tab=starboard&enable=1로 이동한 뒤 대기 중 켜기를 실행하고 enable을 지워요", async () => {
		vi.useFakeTimers();
		await render(<ServerDashboard guildId="guild-1" manageable guildName="테스트 서버" />);

		const enableStarboard = Array.from(host.querySelectorAll("button")).find((btn) => btn.textContent === "스타보드 켜기 이동")!;
		await act(async () => enableStarboard.click());

		expect(nav.replace).toHaveBeenNthCalledWith(1, "/servers/guild-1?tab=starboard&enable=1", { scroll: false });

		await act(async () => {
			vi.runAllTimers();
		});

		expect(toggleMocks.onToggle).toHaveBeenCalledWith(true);
		expect(nav.replace).toHaveBeenLastCalledWith("/servers/guild-1?tab=starboard", { scroll: false });
	});
});
