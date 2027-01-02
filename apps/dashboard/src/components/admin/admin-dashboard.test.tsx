// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PanelHeader } from "@/components/servers/settings-shared";

import { AdminDashboard } from "./admin-dashboard";

vi.mock("@/components/admin/guilds-data-panel", () => ({ GuildsDataPanel: () => <PanelHeader title="길드 데이터" /> }));
vi.mock("@/components/admin/incident-notice-panel", () => ({ IncidentNoticePanel: () => <PanelHeader title="장애 공지" /> }));
vi.mock("@/components/admin/nodes-control-panel", () => ({ NodesAndControlPanel: () => <PanelHeader title="노드·봇 제어" /> }));
vi.mock("@/components/admin/overview-panel", () => ({ OverviewPanel: () => <PanelHeader title="전체 현황" /> }));
vi.mock("@/components/admin/social-subscriptions-panel", () => ({ SocialSubscriptionsPanel: () => <PanelHeader title="소셜 알림 구독" /> }));
vi.mock("@/components/admin/usage-panel", () => ({ UsagePanel: () => <PanelHeader title="사용 지표" /> }));
vi.mock("@/components/admin/users-data-panel", () => ({ UsersDataPanel: () => <PanelHeader title="사용자·기억 데이터" /> }));
vi.mock("@/components/primitives/sidebar-indicator", () => ({
	SidebarIndicatorOverlay: () => null,
	useSidebarIndicator: () => ({ ready: false, top: 0, height: 0 }),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("AdminDashboard", () => {
	it("lists the 7 panels in a list pane from expanded and hides the drawer trigger there", async () => {
		await act(async () => root.render(<><div id="navbar-menu-slot" /><AdminDashboard /></>));

		const list = host.querySelector("aside");
		expect(list?.className).toContain("max-expanded:hidden");
		expect(list?.querySelectorAll("nav button")).toHaveLength(7);

		const trigger = host.querySelector<HTMLButtonElement>('#navbar-menu-slot button[aria-label="기능 메뉴 열기"]');
		expect(trigger?.className).toContain("expanded:hidden");
		expect(host.querySelector('[role="tablist"]')).toBeNull();
	});

	it("opens the panel list in a drawer and switches the panel", async () => {
		await act(async () => root.render(<><div id="navbar-menu-slot" /><AdminDashboard /></>));

		await act(async () => host.querySelector<HTMLButtonElement>('#navbar-menu-slot button[aria-label="기능 메뉴 열기"]')!.click());
		const drawerNav = document.querySelector('[role="dialog"] nav[aria-label="관리자 패널"]');
		expect(drawerNav).not.toBeNull();

		const usage = Array.from(drawerNav!.querySelectorAll("button")).find((btn) => btn.textContent?.includes("사용 지표"))!;
		await act(async () => usage.click());
		expect(host.querySelector("h2")?.textContent).toContain("사용 지표");
	});
});
