"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getBotModule, isModuleDisabled, sanitizeDisabledModules } from "@sirubot/utils/modules";
import { LayoutGrid, Power, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useGuildSettings } from "@/hooks/use-guild-settings";
import { useServerSummary } from "@/hooks/use-server-summary";
import { notifyApiError, notifySaved } from "@/lib/notify";
import { withPending } from "@/lib/with-pending";

import { FeatureList } from "./feature-list";
import { FEATURE_MAP, FeatureIcon, FEATURES } from "./feature-registry";
import { FeaturePendingEnableProvider, FeatureSwitcherProvider } from "./feature-switcher";
import { ModuleIcon } from "./module-icon";
import { toggleModuleDisabled } from "./module-toggle";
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
import { hasUnsavedActiveSettings, PanelLoading, registerSettingsDiscardHandler, saveActiveSettings, SettingsPanelActive } from "./settings-shared";
import { UnsavedNavigationGuard } from "./unsaved-navigation-guard";

function TabLoadingFallback() {
  return <PanelLoading label="불러오는 중..." decorative />;
}

const AiSettings = dynamic(() => import("./ai-settings").then((m) => m.AiSettings), { loading: TabLoadingFallback });
const CustomCommandsSettings = dynamic(() => import("./custom-commands-settings").then((m) => m.CustomCommandsSettings), { loading: TabLoadingFallback });
const AssetsSettings = dynamic(() => import("./assets-settings").then((m) => m.AssetsSettings), { loading: TabLoadingFallback });
const BotProfileSettings = dynamic(() => import("./bot-profile-settings").then((m) => m.BotProfileSettings), { loading: TabLoadingFallback });
const MusicSettings = dynamic(() => import("./music-settings").then((m) => m.MusicSettings), { loading: TabLoadingFallback });
const ServerStatsTab = dynamic(() => import("./server-stats-tab"), { loading: TabLoadingFallback });
const ChannelSettings = dynamic(() => import("./channel-settings").then((m) => m.ChannelSettings), { loading: TabLoadingFallback });
const CountingSettings = dynamic(() => import("./counting-settings").then((m) => m.CountingSettings), { loading: TabLoadingFallback });
const EmojiEnlargeSettings = dynamic(() => import("./chat-tools-settings").then((m) => m.EmojiEnlargeSettings), { loading: TabLoadingFallback });
const QuoteSettings = dynamic(() => import("./chat-tools-settings").then((m) => m.QuoteSettings), { loading: TabLoadingFallback });
const EmbedFixSettings = dynamic(() => import("./chat-tools-settings").then((m) => m.EmbedFixSettings), { loading: TabLoadingFallback });
const JtcSettings = dynamic(() => import("./jtc-settings").then((m) => m.JtcSettings), { loading: TabLoadingFallback });
const SocialAlertsSettings = dynamic(() => import("./social-alerts-settings"), { loading: TabLoadingFallback });
const MemberGreetingSettings = dynamic(() => import("./member-greeting-settings").then((m) => m.MemberGreetingSettings), { loading: TabLoadingFallback });
const BirthdaySettings = dynamic(() => import("./birthday-settings").then((m) => m.BirthdaySettings), { loading: TabLoadingFallback });
const TicketSettings = dynamic(() => import("./ticket-settings").then((m) => m.TicketSettings), { loading: TabLoadingFallback });
const StarboardSettings = dynamic(() => import("./starboard-settings").then((m) => m.StarboardSettings), { loading: TabLoadingFallback });
const ScheduledMessagesSettings = dynamic(() => import("./scheduled-messages-settings").then((m) => m.ScheduledMessagesSettings), { loading: TabLoadingFallback });
const GiveawaysSettings = dynamic(() => import("./giveaways-settings").then((m) => m.GiveawaysSettings), { loading: TabLoadingFallback });
const RolePanelsSettings = dynamic(() => import("./role-panels-settings").then((m) => m.RolePanelsSettings), { loading: TabLoadingFallback });

function supportsPendingEnable(key: ServerTabKey): boolean {
  if (key === "home") return false;
  return Boolean(FEATURE_MAP.get(key)?.toggle?.missing);
}

function NotManageable() {
  return (
    <Card
      padding="lg"
      className="text-sm text-muted-foreground space-y-2 border-0"
    >
      <p className="flex items-center gap-2 font-bold text-foreground">
        <ShieldAlert size={16} className="text-warning" /> 설정은 서버 관리자만
        변경할 수 있어요.
      </p>
      <p>
        서버 관리자(Manage Server) 권한이 필요해요. 서버 설정에서 권한을 받은 뒤
        다시 시도해 주세요.
      </p>
    </Card>
  );
}

export function ServerDashboard({
  guildId,
  manageable,
  guildName,
  guildIcon = null,
  switcher,
  mobileSwitcher,
}: {
  guildId: string;
  manageable: boolean;
  guildName: string | null;
  guildIcon?: string | null;
  switcher?: React.ReactNode;
  mobileSwitcher?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const initialTab = resolveServerTab(searchParams.get("tab"));
  const initialPendingEnable =
    searchParams.get("enable") === "1" && supportsPendingEnable(initialTab) ? initialTab : null;
  const [tab, setTab] = useState<ServerTabKey>(initialTab);
  const [visitedTabs, setVisitedTabs] = useState<Set<ServerTabKey>>(() => new Set([initialTab]));
  const [pendingNav, setPendingNav] = useState<{ tab: ServerTabKey; enable?: boolean } | null>(null);
  const [pendingEnableTab, setPendingEnableTab] = useState<ServerTabKey | null>(initialPendingEnable);
  const [savingBeforeLeave, setSavingBeforeLeave] = useState(false);
  const [panelResets, setPanelResets] = useState<Partial<Record<ServerTabKey, number>>>({});
  const suppressNextEnableParamRef = useRef<ServerTabKey | null>(null);
  const prevTabRef = useRef<ServerTabKey>(initialTab);
  const { settings, saving: savingModules, save: saveSettings } = useGuildSettings(guildId, manageable);
  const { reload: reloadSummary } = useServerSummary(guildId, manageable && tab === "home");
  const disabledModules = useMemo(() => sanitizeDisabledModules(settings?.disabledModules), [settings?.disabledModules]);
  const navItems: ServerFeatureItem[] = [
    { key: "home", label: "기능 목록", icon: <LayoutGrid size={14} aria-hidden />, group: "general" },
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
    const enableParam = params.get("enable");
    const hasEnable = enableParam === "1";
    const dropEnable = enableParam !== null && (!hasEnable || !supportsPendingEnable(resolved));

    setTab(resolved);
    setVisitedTabs((prev) => (prev.has(resolved) ? prev : new Set(prev).add(resolved)));

    if (hasEnable && supportsPendingEnable(resolved)) {
      if (suppressNextEnableParamRef.current === resolved) {
        suppressNextEnableParamRef.current = null;
      } else {
        setPendingEnableTab(resolved);
      }
    } else if (!hasEnable) {
      suppressNextEnableParamRef.current = null;
    }

    if (isLegacyAlias || dropEnable) {
      if (isLegacyAlias) params.set("tab", resolved);
      if (dropEnable) params.delete("enable");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  }, [pathname, router, search]);

  const commitTab = (nextTab: ServerTabKey, options?: { enable?: boolean }) => {
    const enable = Boolean(options?.enable) && supportsPendingEnable(nextTab);
    setTab(nextTab);
    setVisitedTabs((prev) => (prev.has(nextTab) ? prev : new Set(prev).add(nextTab)));
    suppressNextEnableParamRef.current = enable ? nextTab : null;
    setPendingEnableTab(enable ? nextTab : null);
    const params = new URLSearchParams(search);
    params.set("tab", nextTab);
    if (enable) params.set("enable", "1");
    else params.delete("enable");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const selectTab = (value: string, options?: { enable?: boolean }) => {
    const nextTab = resolveServerTab(value);
    if (nextTab === tab && !options?.enable) return;
    if (hasUnsavedActiveSettings()) {
      setPendingNav({ tab: nextTab, enable: options?.enable });
      return;
    }
    commitTab(nextTab, options);
  };

  const backToList = () => selectTab("home");

  const consumePendingEnable = () => {
    setPendingEnableTab(null);
    const params = new URLSearchParams(search);
    params.set("tab", tab);
    params.delete("enable");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const enableActiveModule = async () => {
    if (!activeDisabledModule || savingModules) return;
    try {
      await saveSettings({
        disabledModules: toggleModuleDisabled(disabledModules, activeDisabledModule.id, true),
      });
      notifySaved(`${activeDisabledModule.label} 모듈을 켰어요.`);
    } catch (err) {
      notifyApiError(err, "모듈을 켜지 못했어요.");
    }
  };

  useEffect(
    () => registerSettingsDiscardHandler(() => setPanelResets((prev) => ({ ...prev, [tab]: (prev[tab] ?? 0) + 1 }))),
    [tab],
  );

  const discardAndLeave = () => {
    if (!pendingNav) return;
    setPanelResets((prev) => ({ ...prev, [tab]: (prev[tab] ?? 0) + 1 }));
    commitTab(pendingNav.tab, { enable: pendingNav.enable });
    setPendingNav(null);
  };

  const saveAndLeave = async () => {
    if (!pendingNav || savingBeforeLeave) return;
    await withPending(setSavingBeforeLeave, async () => {
      const saved = await saveActiveSettings();
      if (saved) {
        commitTab(pendingNav.tab, { enable: pendingNav.enable });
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
      case "social":
        return <SocialAlertsSettings guildId={guildId} visible={tab === "social"} />;
      case "profile":
        return <BotProfileSettings guildId={guildId} />;
      case "assets":
        return <AssetsSettings guildId={guildId} />;
      case "music":
        return <MusicSettings guildId={guildId} />;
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
    }
  };

  if (!manageable) return <NotManageable />;

  return (
    <div className="animate-page-in">
      <UnsavedNavigationGuard />
      <div className="flex flex-col items-start gap-4 lg:flex-row lg:gap-8">
        <ServerFeatureSidebar items={navItems} active={tab} onSelect={selectTab} groupLabels={SERVER_TAB_GROUPS} header={switcher} />

        <FeatureSwitcherProvider
          backToList={tab !== "home" ? backToList : undefined}
          consumePendingEnable={consumePendingEnable}
          guild={guildName ? { id: guildId, name: guildName, icon: guildIcon } : undefined}
        >
        <div className="w-full min-w-0 flex-1">
          <Tabs
            value={tab}
            onValueChange={(value) => selectTab(String(value))}
            className="w-full"
            aria-label="서버 설정 패널"
          >
            <ServerMobileNav items={navItems} active={tab} onSelect={selectTab} groupLabels={SERVER_TAB_GROUPS} trailing={mobileSwitcher} />
            {activeDisabledModule && (
              <div
                role="status"
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface-2 px-4 py-3 text-sm"
              >
                <p className="min-w-0 text-muted-foreground">
                  <span className="font-bold text-foreground">
                    <ModuleIcon id={activeDisabledModule.id} className="mr-1" />
                    {activeDisabledModule.label}
                  </span>{" "}
                  모듈이 꺼져 있어요.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingModules}
                  onClick={() => void enableActiveModule()}
                  className="shrink-0"
                >
                  <Power size={14} aria-hidden />
                  모듈 켜기
                </Button>
              </div>
            )}
            {SERVER_TABS.map((item) => (
              <TabsContent
                key={item.key}
                value={item.key}
                className="pt-0 lg:pt-0"
                keepMounted
              >
                <SettingsPanelActive.Provider value={tab === item.key}>
                <FeaturePendingEnableProvider active={pendingEnableTab === item.key && tab === item.key}>
                {visitedTabs.has(item.key) && (
                  <Fragment key={panelResets[item.key] ?? 0}>
                    {renderTabPanel(item.key)}
                  </Fragment>
                )}
                </FeaturePendingEnableProvider>
                </SettingsPanelActive.Provider>
              </TabsContent>
            ))}
          </Tabs>
        </div>
        </FeatureSwitcherProvider>
      </div>
      <Dialog open={pendingNav !== null} onOpenChange={(open) => { if (!open && !savingBeforeLeave) setPendingNav(null); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>저장하지 않은 변경 사항이 있어요</DialogTitle>
            <DialogDescription>다른 탭으로 이동하기 전에 변경 사항을 저장하거나 취소해 주세요.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" className="min-h-11" disabled={savingBeforeLeave} onClick={() => setPendingNav(null)}>
              계속 편집
            </Button>
            <Button variant="secondary" className="min-h-11" disabled={savingBeforeLeave} onClick={discardAndLeave}>
              변경 취소
            </Button>
            <Button variant="cta" className="min-h-11" loading={savingBeforeLeave} onClick={() => void saveAndLeave()}>
              저장하기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
