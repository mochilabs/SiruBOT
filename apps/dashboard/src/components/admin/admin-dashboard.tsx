"use client";

import { useCallback, useState } from "react";
import { Activity, BarChart3, Bell, Megaphone, RadioTower, Server, UserRound } from "lucide-react";

import { GuildsDataPanel } from "@/components/admin/guilds-data-panel";
import { IncidentNoticePanel } from "@/components/admin/incident-notice-panel";
import { NodesAndControlPanel } from "@/components/admin/nodes-control-panel";
import { OverviewPanel } from "@/components/admin/overview-panel";
import { SocialSubscriptionsPanel } from "@/components/admin/social-subscriptions-panel";
import { UsagePanel } from "@/components/admin/usage-panel";
import { UsersDataPanel } from "@/components/admin/users-data-panel";
import { ListDetailLayout } from "@/components/layout/list-detail-layout";
import { DockSearchRegistration } from "@/components/navbar/dock-menu";
import { NavbarMenuButton } from "@/components/navbar/navbar-slots";
import { ServerFeatureSidebar } from "@/components/servers/server-feature-sidebar";
import { ServerMobileNav } from "@/components/servers/server-mobile-nav";
import { PanelNavIcon } from "@/components/servers/settings-shared";

const ADMIN_TABS = [
	{ key: "overview", label: "전체 현황", icon: <Activity size={16} /> },
	{ key: "usage", label: "사용 지표", icon: <BarChart3 size={16} /> },
	{ key: "nodes", label: "노드·봇 제어", icon: <RadioTower size={16} /> },
	{ key: "notice", label: "장애 공지", icon: <Megaphone size={16} /> },
	{ key: "guilds", label: "길드 데이터", icon: <Server size={16} /> },
	{ key: "users", label: "사용자·기억 데이터", icon: <UserRound size={16} /> },
	{ key: "social", label: "소셜 알림 구독", icon: <Bell size={16} /> },
] as const;

const ADMIN_NAV_LABEL = "관리자 패널";

type AdminTabKey = (typeof ADMIN_TABS)[number]["key"];

export function AdminDashboard() {
	const [activeTab, setActiveTab] = useState<AdminTabKey>("overview");

	function renderActivePanel() {
		switch (activeTab) {
			case "overview":
				return <OverviewPanel />;
			case "usage":
				return <UsagePanel />;
			case "nodes":
				return <NodesAndControlPanel />;
			case "notice":
				return <IncidentNoticePanel />;
			case "guilds":
				return <GuildsDataPanel />;
			case "users":
				return <UsersDataPanel />;
			case "social":
				return <SocialSubscriptionsPanel />;
		}
	}

	const [menuOpen, setMenuOpen] = useState(false);
	const openMenu = useCallback(() => setMenuOpen(true), []);
	const selectTab = (key: string) => setActiveTab(key as AdminTabKey);

	return (
		<>
			<NavbarMenuButton label="기능 메뉴 열기" onClick={openMenu} />
      <DockSearchRegistration onOpenMenu={openMenu} menuOpen={menuOpen} />
			<ServerMobileNav items={ADMIN_TABS} active={activeTab} onSelect={selectTab} label={ADMIN_NAV_LABEL} open={menuOpen} onOpenChange={setMenuOpen} />
			<ListDetailLayout
				compactView="detail"
				list={<ServerFeatureSidebar items={ADMIN_TABS} active={activeTab} onSelect={selectTab} label={ADMIN_NAV_LABEL} />}
				detail={
					<PanelNavIcon.Provider value={ADMIN_TABS.find((tab) => tab.key === activeTab)?.icon}>
						{renderActivePanel()}
					</PanelNavIcon.Provider>
				}
			/>
		</>
	);
}
