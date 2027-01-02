"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getBotModule, isModuleDisabled, sanitizeDisabledModules } from "@sirubot/utils/modules";
import { LayoutGrid, ShieldAlert } from "lucide-react";

import { ListDetailLayout } from "@/components/layout/list-detail-layout";
import { DockSearchRegistration } from "@/components/navbar/dock-menu";
import { NavbarContextPortal, NavbarMenuButton } from "@/components/navbar/navbar-slots";
import { ShellCorner, useAppShell } from "@/components/navbar/sidebar-chrome";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useGuildSettings } from "@/hooks/use-guild-settings";
import { useServerSummary } from "@/hooks/use-server-summary";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { withPending } from "@/lib/with-pending";

import { FeatureOffNotice } from "./feature-layout";
import { FeatureList } from "./feature-list";
import { FeaturePreviewPane, FeaturePreviewRegistryProvider, useFeaturePreviewRegistry } from "./feature-preview";
import { FEATURE_MAP, FeatureIcon, type FeatureKey, FEATURES } from "./feature-registry";
import { toggleModuleDisabled } from "./module-toggle";
import { saveBeforeLeaving } from "./save-before-leaving";
import { type ServerFeatureItem, ServerFeatureSidebar } from "./server-feature-sidebar";
import { ServerMobileNav } from "./server-mobile-nav";
import {
  getTabModule,
  LEGACY_TAB_ALIASES,
  resolveServerTab,
  SERVER_TAB_GROUPS,
  SERVER_TABS,
  type ServerTabKey,
} from "./server-tabs";
import { getDirtySaveBarPanelKeys, hasUnsavedActiveSettings, PanelDescription, PanelLoading, PanelNavIcon, registerSettingsDiscardHandler, SelectServerTab, SettingsPanelActive, SettingsPanelKey, SettingsPanelName } from "./settings-shared";
import { syncGuardLocation, UnsavedNavigationGuard } from "./unsaved-navigation-guard";

function TabLoadingFallback() {
  return <PanelLoading label="불러오고 있어요..." decorative />;
}

const AiSettings = dynamic(() => import("./ai-settings").then((m) => m.AiSettings), { loading: TabLoadingFallback });
const CustomCommandsSettings = dynamic(() => import("./custom-commands-settings").then((m) => m.CustomCommandsSettings), { loading: TabLoadingFallback });
const AssetsSettings = dynamic(() => import("./assets-settings").then((m) => m.AssetsSettings), { loading: TabLoadingFallback });
const BotProfileSettings = dynamic(() => import("./bot-profile-settings").then((m) => m.BotProfileSettings), { loading: TabLoadingFallback });
const MusicSettings = dynamic(() => import("./music-settings").then((m) => m.MusicSettings), { loading: TabLoadingFallback });
const ServerStatsTab = dynamic(() => import("./server-stats-tab"), { loading: TabLoadingFallback });
const ChannelSettings = dynamic(() => import("./channel-settings").then((m) => m.ChannelSettings), { loading: TabLoadingFallback });
const CommandChannelsSettings = dynamic(() => import("./command-channels-settings").then((m) => m.CommandChannelsSettings), { loading: TabLoadingFallback });
const ChannelFeaturesSettings = dynamic(() => import("./channel-features-settings").then((m) => m.ChannelFeaturesSettings), { loading: TabLoadingFallback });
const CountingSettings = dynamic(() => import("./counting-settings").then((m) => m.CountingSettings), { loading: TabLoadingFallback });
const FlightSettings = dynamic(() => import("./chat-tools-settings").then((m) => m.FlightSettings), { loading: TabLoadingFallback });
const EmojiEnlargeSettings = dynamic(() => import("./chat-tools-settings").then((m) => m.EmojiEnlargeSettings), { loading: TabLoadingFallback });
const QuoteSettings = dynamic(() => import("./chat-tools-settings").then((m) => m.QuoteSettings), { loading: TabLoadingFallback });
const EmbedFixSettings = dynamic(() => import("./chat-tools-settings").then((m) => m.EmbedFixSettings), { loading: TabLoadingFallback });
const JtcSettings = dynamic(() => import("./jtc-settings").then((m) => m.JtcSettings), { loading: TabLoadingFallback });
const SocialAlertsSettings = dynamic(() => import("./social-alerts-settings"), { loading: TabLoadingFallback });
const MemberGreetingSettings = dynamic(() => import("./member-greeting-settings").then((m) => m.MemberGreetingSettings), { loading: TabLoadingFallback });
const BirthdaySettings = dynamic(() => import("./birthday-settings").then((m) => m.BirthdaySettings), { loading: TabLoadingFallback });
const TicketSettings = dynamic(() => import("./ticket-settings").then((m) => m.TicketSettings), { loading: TabLoadingFallback });
const SecuritySettings = dynamic(() => import("./security-settings").then((m) => m.SecuritySettings), { loading: TabLoadingFallback });
const StarboardSettings = dynamic(() => import("./starboard-settings").then((m) => m.StarboardSettings), { loading: TabLoadingFallback });
const ScheduledMessagesSettings = dynamic(() => import("./scheduled-messages-settings").then((m) => m.ScheduledMessagesSettings), { loading: TabLoadingFallback });
const GiveawaysSettings = dynamic(() => import("./giveaways-settings").then((m) => m.GiveawaysSettings), { loading: TabLoadingFallback });
const RolePanelsSettings = dynamic(() => import("./role-panels-settings").then((m) => m.RolePanelsSettings), { loading: TabLoadingFallback });

export function NotManageable() {
  return (
    <Card
      padding="lg"
      className="text-sm text-muted-foreground space-y-2 border-0"
    >
      <p className="flex items-center gap-2 font-bold text-foreground">
        <ShieldAlert size={16} className="text-warning" /> 설정은 서버 관리자만 변경할 수 있어요.</p>
      <p>
        서버 관리자(Manage Server) 권한이 필요해요. 서버 설정에서 권한을 받은 뒤 다시 시도해 주세요.</p>
    </Card>
  );
}

export function ServerDashboard({
  guildId,
  manageable,
  guildName,
  panelLyricsEnabled = true,
  switcher,
  sidebarSwitcher,
}: {
  guildId: string;
  manageable: boolean;
  guildName: string | null;
  panelLyricsEnabled?: boolean;
  /** Shown in the navbar on phones. */
  switcher?: React.ReactNode;
  /** Shown atop the feature sidebar on wide screens and atop the feature menu in between. */
  sidebarSwitcher?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const initialTab = resolveServerTab(searchParams.get("tab"));
  // Without manage rights there is no sidebar to carry the site chrome, so the navbar stays.
  useAppShell(manageable);
  const [tab, setTab] = useState<ServerTabKey>(initialTab);
  const [visitedTabs, setVisitedTabs] = useState<Set<ServerTabKey>>(() => new Set([initialTab]));
  const [pendingNav, setPendingNav] = useState<{ tab: ServerTabKey } | null>(null);
  const [savingBeforeLeave, setSavingBeforeLeave] = useState(false);
  const [panelResets, setPanelResets] = useState<Partial<Record<ServerTabKey, number>>>({});
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = useCallback(() => setMenuOpen(true), []);
  const prevTabRef = useRef<ServerTabKey>(initialTab);
  const { count: previewCount, registry: previewRegistry } = useFeaturePreviewRegistry();
  const { settings, saving: savingModules, save: saveSettings } = useGuildSettings(guildId, manageable);
  const { reload: reloadSummary } = useServerSummary(guildId, manageable && tab === "home");
  const disabledModules = useMemo(() => sanitizeDisabledModules(settings?.disabledModules), [settings?.disabledModules]);
  const navItems: ServerFeatureItem[] = [
    { key: "home", label: "기능 목록", icon: <LayoutGrid size={14} aria-hidden /> },
    ...FEATURES.map((feature) => ({
      key: feature.key,
      label: feature.label,
      icon: <FeatureIcon feature={feature} size={14} />,
      group: feature.group,
      dimmed: feature.module ? isModuleDisabled(disabledModules, feature.module) : false,
      href: feature.href?.(guildId),
    })),
  ];
  const activeTabModule = getTabModule(tab);
  const activeDisabledModule =
    activeTabModule && isModuleDisabled(disabledModules, activeTabModule) ? getBotModule(activeTabModule) : null;

  useEffect(() => {
    if (prevTabRef.current !== "home" && tab === "home") {
      reloadSummary();
    }
    prevTabRef.current = tab;
  }, [tab, reloadSummary]);

  useEffect(() => {
    const params = new URLSearchParams(search);
    const rawTab = params.get("tab");
    const resolved = resolveServerTab(rawTab);
    const isLegacyAlias = rawTab !== null && Object.hasOwn(LEGACY_TAB_ALIASES, rawTab);

    setTab(resolved);
    setVisitedTabs((prev) => (prev.has(resolved) ? prev : new Set(prev).add(resolved)));

    if (isLegacyAlias) {
      params.set("tab", resolved);
      const nextUrl = `${pathname}?${params.toString()}`;
      syncGuardLocation(nextUrl);
      router.replace(nextUrl, { scroll: false });
    } else {
      syncGuardLocation(`${pathname}${search ? `?${search}` : ""}`);
    }
  }, [pathname, router, search]);

  const commitTab = (nextTab: ServerTabKey) => {
    setTab(nextTab);
    setVisitedTabs((prev) => (prev.has(nextTab) ? prev : new Set(prev).add(nextTab)));
    const params = new URLSearchParams(search);
    params.set("tab", nextTab);
    const nextUrl = `${pathname}?${params.toString()}`;
    syncGuardLocation(nextUrl);
    router.push(nextUrl, { scroll: false });
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const selectTab = (value: string) => {
    const nextTab = resolveServerTab(value);
    if (nextTab === tab) return;
    if (hasUnsavedActiveSettings()) {
      setPendingNav({ tab: nextTab });
      return;
    }
    commitTab(nextTab);
  };

  const enableActiveModule = async () => {
    if (!activeDisabledModule || savingModules) return;
    try {
      await saveSettings({
        disabledModules: toggleModuleDisabled(disabledModules, activeDisabledModule.id, true),
      });
      notifySaved(`${activeDisabledModule.label} 모듈을 켰어요.`);
    } catch (err) {
      notifyApiError(err, "모듈 상태를 바꾸지 못했어요.");
    }
  };

  useEffect(
    () =>
      registerSettingsDiscardHandler(() => {
        if (!hasUnsavedActiveSettings()) return;
        setPanelResets((prev) => ({ ...prev, [tab]: (prev[tab] ?? 0) + 1 }));
      }),
    [tab],
  );

  const discardDirtyPanels = useCallback(() => {
    const dirtyPanels = getDirtySaveBarPanelKeys();
    if (dirtyPanels.size === 0) return;
    setPanelResets((prev) => {
      const next = { ...prev };
      for (const key of dirtyPanels) {
        const tabKey = key as ServerTabKey;
        next[tabKey] = (next[tabKey] ?? 0) + 1;
      }
      return next;
    });
  }, []);

  const discardAndLeave = () => {
    if (!pendingNav) return;
    setPanelResets((prev) => ({ ...prev, [tab]: (prev[tab] ?? 0) + 1 }));
    commitTab(pendingNav.tab);
    setPendingNav(null);
  };

  const saveAndLeave = async () => {
    if (!pendingNav || savingBeforeLeave) return;
    await withPending(setSavingBeforeLeave, async () => {
      const saved = await saveBeforeLeaving("active");
      if (saved) {
        commitTab(pendingNav.tab);
      }
      setPendingNav(null);
    });
  };

  const renderTabPanel = (key: ServerTabKey) => {
    switch (key) {
      case "home":
        return <FeatureList guildId={guildId} onSelect={selectTab} />;
      case "channels":
        return <ChannelSettings guildId={guildId} />;
      case "channel-features":
        return <ChannelFeaturesSettings guildId={guildId} />;
      case "command-channels":
        return <CommandChannelsSettings guildId={guildId} />;
      case "social":
        return <SocialAlertsSettings guildId={guildId} visible={tab === "social"} />;
      case "profile":
        return <BotProfileSettings guildId={guildId} />;
      case "assets":
        return <AssetsSettings guildId={guildId} />;
      case "music":
        return <MusicSettings guildId={guildId} panelLyricsEnabled={panelLyricsEnabled} />;
      case "stats":
        return <ServerStatsTab guildId={guildId} />;
      case "welcome":
        return <MemberGreetingSettings guildId={guildId} visible={tab === "welcome"} guildName={guildName} kind="welcome" />;
      case "goodbye":
        return <MemberGreetingSettings guildId={guildId} visible={tab === "goodbye"} guildName={guildName} kind="goodbye" />;
      case "role-panels":
        return <RolePanelsSettings guildId={guildId} />;
      case "ticket":
        return <TicketSettings guildId={guildId} />;
      case "security":
        return <SecuritySettings guildId={guildId} guildName={guildName} />;
      case "starboard":
        return <StarboardSettings guildId={guildId} />;
      case "jtc":
        return <JtcSettings guildId={guildId} />;
      case "birthday":
        return <BirthdaySettings guildId={guildId} visible={tab === "birthday"} guildName={guildName} />;
      case "counting":
        return <CountingSettings guildId={guildId} />;
      case "custom-commands":
        return <CustomCommandsSettings guildId={guildId} />;
      case "scheduled-messages":
        return <ScheduledMessagesSettings guildId={guildId} />;
      case "giveaways":
        return <GiveawaysSettings guildId={guildId} />;
      case "ai":
        return <AiSettings guildId={guildId} />;
      case "emoji-enlarge":
        return <EmojiEnlargeSettings guildId={guildId} />;
      case "quote":
        return <QuoteSettings guildId={guildId} />;
      case "embed-fix":
        return <EmbedFixSettings guildId={guildId} />;
      case "flight":
        return <FlightSettings guildId={guildId} />;
    }
  };

  if (!manageable) return <NotManageable />;

  return (
    <FeaturePreviewRegistryProvider value={previewRegistry}>
    <div data-route-fade className="animate-page-in">
      <UnsavedNavigationGuard onDiscardDrafts={discardDirtyPanels} />
      {switcher && <NavbarContextPortal><div className="min-w-0 md:hidden">{switcher}</div></NavbarContextPortal>}
      <NavbarMenuButton label="기능 메뉴 열기" onClick={openMenu} />
      <DockSearchRegistration onOpenMenu={openMenu} menuOpen={menuOpen} />
      <ListDetailLayout
        compactView="detail"
        className="expanded:gap-0"
        support={<FeaturePreviewPane />}
        supportActive={previewCount > 0}
        list={<ServerFeatureSidebar items={navItems} active={tab} onSelect={selectTab} groupLabels={SERVER_TAB_GROUPS} header={sidebarSwitcher} variant="window" />}
        detail={
        <div className="w-full min-w-0">
          {manageable && <ShellCorner />}
          <div className="animate-page-in expanded:px-8 expanded:pt-8 expanded:pb-16 large:px-12">
          <Tabs
            value={tab}
            onValueChange={(value) => selectTab(String(value))}
            className="w-full"
            aria-label="서버 설정 패널"
          >
            <ServerMobileNav items={navItems} active={tab} onSelect={selectTab} groupLabels={SERVER_TAB_GROUPS} header={sidebarSwitcher} open={menuOpen} onOpenChange={setMenuOpen} />
            {activeDisabledModule && (
              <FeatureOffNotice
                className="mb-4"
                action={
                  <Button variant="primary" size="sm" loading={savingModules} onClick={() => void enableActiveModule()}>
                    모듈 켜기
                  </Button>
                }
              >
                <p className="text-base font-semibold text-foreground">{activeDisabledModule.label} 모듈이 꺼져 있어요</p>
                <p className="mt-0.5">켤 때까지 동작하지 않아요. 설정은 그대로 남아 있어요.</p>
              </FeatureOffNotice>
            )}
            {SERVER_TABS.map((item) => (
              <TabsContent
                key={item.key}
                value={item.key}
                className="pt-0"
                keepMounted
              >
                <SettingsPanelActive.Provider value={tab === item.key}>
                <SettingsPanelKey.Provider value={item.key}>
                <SettingsPanelName.Provider value={navItems.find((nav) => nav.key === item.key)?.label ?? null}>
                <PanelDescription.Provider value={FEATURE_MAP.get(item.key as FeatureKey)?.description}>
                <PanelNavIcon.Provider value={navItems.find((nav) => nav.key === item.key)?.icon}>
                <SelectServerTab.Provider value={selectTab}>
                {visitedTabs.has(item.key) && (
                  <Fragment key={panelResets[item.key] ?? 0}>
                    {renderTabPanel(item.key)}
                  </Fragment>
                )}
                </SelectServerTab.Provider>
                </PanelNavIcon.Provider>
                </PanelDescription.Provider>
                </SettingsPanelName.Provider>
                </SettingsPanelKey.Provider>
                </SettingsPanelActive.Provider>
              </TabsContent>
            ))}
          </Tabs>
          </div>
        </div>
        }
      />
      <Dialog open={pendingNav !== null} onOpenChange={(open) => { if (!open && !savingBeforeLeave) setPendingNav(null); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>저장하지 않은 변경 사항</DialogTitle>
            <DialogDescription>이동하기 전에 변경 사항을 저장할까요?</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" className="min-h-11" disabled={savingBeforeLeave} onClick={() => setPendingNav(null)}>
              계속 편집
            </Button>
            <Button variant="secondary" className="min-h-11" disabled={savingBeforeLeave} onClick={discardAndLeave}>
              저장하지 않고 이동</Button>
            <Button variant="cta" className="min-h-11" loading={savingBeforeLeave} onClick={() => void saveAndLeave()}>
              저장하기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </FeaturePreviewRegistryProvider>
  );
}
