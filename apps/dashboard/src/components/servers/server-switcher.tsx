"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import { Check, Search } from "lucide-react";

import { ExpandChevron } from "@/components/motion/form-icons";
import type { EnrichedGuild } from "@/components/servers/guild-card.types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useInvitePopup } from "@/hooks/use-invite-popup";
import { minWidth } from "@/lib/breakpoints";
import { discordGuildIconUrl } from "@/lib/discord-cdn";
import { decomposeHangul } from "@/lib/hangul";
import { useAuthedSWR } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

import { saveBeforeLeaving } from "./save-before-leaving";
import { resolveServerTab } from "./server-tabs";
import { hasUnsavedSettings } from "./settings-shared";

function matchesGuildQuery(name: string, query: string): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return true;
  if (name.toLocaleLowerCase().includes(normalizedQuery)) return true;
  const chosung = [...name].map((ch) => decomposeHangul(ch)[0] ?? ch).join("").toLocaleLowerCase();
  return chosung.includes(normalizedQuery);
}

interface ServerListResponse { guilds: EnrichedGuild[] }

function GuildIcon({ id, name, icon }: { id: string; name: string; icon: string | null }) {
  return icon ? (
    <Image src={discordGuildIconUrl(id, icon, 64)} alt="" width={32} height={32} className="size-8 shrink-0 rounded-guild object-cover" />
  ) : (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-guild bg-surface-2 text-sm font-semibold text-muted-foreground" aria-hidden>{name.slice(0, 1)}</span>
  );
}

export function ServerSwitcher({ guildId, guildName, icon, variant = "header" }: { guildId: string; guildName: string; icon: string | null; variant?: "header" | "sidebar" | "navbar" }) {
  const sidebar = variant === "sidebar";
  const navbar = variant === "navbar";
  const popoverOnly = sidebar;
  const router = useRouter();
  const { openInvite } = useInvitePopup();
  const searchParams = useSearchParams();
  const { data, error, isLoading, mutate } = useAuthedSWR<ServerListResponse>("/api/servers", "/servers");
  const [query, setQuery] = useState("");
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingGuild, setPendingGuild] = useState<EnrichedGuild | null>(null);
  const [savingBeforeSwitch, setSavingBeforeSwitch] = useState(false);
  const desktopTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const manageableGuilds = useMemo(() => {
    return (data?.guilds ?? []).filter((guild) => guild.isManageable && matchesGuildQuery(guild.name, query));
  }, [data?.guilds, query]);
  const tab = resolveServerTab(searchParams.get("tab"));

  useEffect(() => {
    if (popoverOnly) return;
    const handleResize = () => {
      if (window.matchMedia(minWidth("sm")).matches) {
        setMobileOpen(false);
      } else {
        setDesktopOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [popoverOnly]);

  const closePicker = () => { setDesktopOpen(false); setMobileOpen(false); setQuery(""); };
  const navigate = (guild: EnrichedGuild) => {
    closePicker();
    router.push(`/servers/${guild.id}?tab=${encodeURIComponent(tab)}`);
  };
  const saveAndSwitch = async () => {
    if (!pendingGuild || savingBeforeSwitch) return;
    const target = pendingGuild;
    await withPending(setSavingBeforeSwitch, async () => {
      const saved = await saveBeforeLeaving("all");
      if (saved) {
        navigate(target);
      }
      setPendingGuild(null);
    });
  };
  const selectGuild = (guild: EnrichedGuild) => {
    if (!guild.isInstalled) { openInvite({ guildId: guild.id }); return; }
    if (guild.id === guildId) { closePicker(); return; }
    if (hasUnsavedSettings()) { closePicker(); setPendingGuild(guild); return; }
    navigate(guild);
  };
  const triggerContent = (open: boolean) => <>
    <GuildIcon id={guildId} name={guildName} icon={icon} />
    <span className={`min-w-0 flex-1 truncate text-left ${navbar ? "max-lg:md:hidden" : ""}`}>{guildName}</span>
    <ExpandChevron open={open} size={18} className={`shrink-0 text-muted-foreground ${navbar ? "max-lg:md:hidden" : ""}`} />
  </>;
  const searchBox = (
    <div className="shrink-0 p-3">
      <InputGroup className="min-h-11 bg-input">
        <InputGroupAddon className="pl-3">
          <Search size={16} aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="서버 이름으로 검색"
          className="min-h-11 text-base sm:text-sm"
          aria-label="서버 검색"
        />
      </InputGroup>
    </div>
  );
  const installedGuilds = manageableGuilds.filter((guild) => guild.isInstalled);
  const invitableGuilds = manageableGuilds.filter((guild) => !guild.isInstalled);
  const renderGuild = (guild: EnrichedGuild) => (
    <button key={guild.id} type="button" onClick={() => selectGuild(guild)}
      aria-current={guild.id === guildId ? "true" : undefined}
      className="flex min-h-12 w-full items-center gap-3 rounded-control px-3 py-2 text-left text-sm font-medium tracking-normal hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <GuildIcon id={guild.id} name={guild.name} icon={guild.icon} />
      <span className="min-w-0 flex-1 break-words">{guild.name}</span>
      {guild.id === guildId && <><Check size={16} aria-hidden /><span className="sr-only">현재 서버</span></>}
      {!guild.isInstalled && <span className="shrink-0 text-xs text-primary-text">봇 초대</span>}
    </button>
  );
  const list = (
    <div role="region" data-stagger className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-2" aria-label="관리할 서버 목록">
      {isLoading ? <p role="status" className="p-4 text-sm text-muted-foreground">서버 목록을 불러오고 있어요...</p>
        : error ? <div className="space-y-2 p-3 text-sm"><p>서버 목록과 현재 설정을 불러오지 못했어요.</p><Button variant="secondary" className="min-h-11" onClick={() => void mutate()}>다시 시도</Button></div>
        : manageableGuilds.length ? <>
          {installedGuilds.map(renderGuild)}
          {installedGuilds.length > 0 && invitableGuilds.length > 0 && (
            <p className="mx-3 mt-2 mb-1 border-t border-border-subtle pt-3 text-2xs font-bold text-muted-foreground">
              봇이 없는 서버
            </p>
          )}
          {invitableGuilds.map(renderGuild)}
        </> : <p className="p-4 text-sm text-muted-foreground">{query ? "검색 결과가 없어요. 다른 이름으로 검색해 주세요." : "관리할 수 있는 서버가 아직 없어요."}</p>}
    </div>
  );
  const triggerClass = (open: boolean) =>
    (navbar ? `h-11 max-w-full min-w-0 justify-start gap-2 px-2 text-sm font-bold tracking-normal lg:max-w-60 ` : sidebar ? `h-auto min-h-12 w-full max-w-full min-w-0 justify-start gap-3 px-3 py-1 text-base font-bold tracking-normal ` : `h-auto min-h-10 max-w-full min-w-0 justify-start gap-2.5 px-2 py-0.5 text-lg font-bold tracking-normal sm:min-h-12 sm:gap-3 sm:py-1 sm:text-2xl `) +
    // In the sidebar it sits on surface-1, so it steps up a tone to read as its own control.
    (sidebar
      ? `bg-surface-2 text-foreground transition-[background-color,transform] duration-fast hover:bg-surface-3 active:scale-[0.98] ${open ? "bg-surface-3" : ""}`
      : `bg-surface-1 transition-[background-color,transform] duration-fast hover:bg-surface-2 active:scale-[0.98] ${open ? "bg-surface-2" : ""}`);

  return (
    <div className={sidebar ? "min-w-0 w-full" : "min-w-0 max-w-full"}>
      <Popover.Root open={desktopOpen} onOpenChange={setDesktopOpen}>
        <Popover.Trigger render={<Button ref={desktopTriggerRef} variant="ghost" aria-label={`${guildName} 서버 선택`} className={`${popoverOnly ? "inline-flex" : "hidden sm:inline-flex"} ${triggerClass(desktopOpen)}`}>{triggerContent(desktopOpen)}</Button>} />
        <Popover.Portal>
          <Popover.Positioner sideOffset={6} align="start" className="isolate z-(--z-overlay) outline-none">
            <Popover.Popup initialFocus={searchRef} className="pop-in flex max-h-[min(70dvh,var(--available-height))] w-96 max-w-[calc(100vw-2rem)] origin-(--transform-origin) flex-col overflow-hidden rounded-menu border border-border-subtle bg-popover text-sm font-medium tracking-normal text-popover-foreground shadow-2xl outline-none">
              <Popover.Title className="sr-only">서버 선택</Popover.Title>
              {searchBox}{list}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      {!popoverOnly && <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetTrigger render={<Button ref={mobileTriggerRef} variant="ghost" aria-label={`${guildName} 서버 선택`} className={`sm:hidden ${triggerClass(mobileOpen)}`}>{triggerContent(mobileOpen)}</Button>} />
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-hidden rounded-t-dialog pb-[env(safe-area-inset-bottom)]">
          <SheetHeader className="px-4 pt-5"><SheetTitle>서버 선택</SheetTitle><SheetDescription>관리할 서버를 고르거나 봇을 초대해요.</SheetDescription></SheetHeader>
          {searchBox}{list}
        </SheetContent>
      </Sheet>}
      <Dialog open={pendingGuild !== null} onOpenChange={(open) => { if (!open && !savingBeforeSwitch) setPendingGuild(null); }}>
        <DialogContent initialFocus={cancelRef} finalFocus={() => (window.matchMedia(minWidth("sm")).matches ? desktopTriggerRef.current : mobileTriggerRef.current)} showCloseButton={false}>
          <DialogHeader><DialogTitle>저장하지 않은 변경 사항</DialogTitle><DialogDescription>서버를 바꾸기 전에 변경 사항을 저장할까요?</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button ref={cancelRef} variant="ghost" className="min-h-11" disabled={savingBeforeSwitch} onClick={() => setPendingGuild(null)}>계속 편집</Button>
            <Button variant="danger" className="min-h-11" disabled={savingBeforeSwitch} onClick={() => { if (pendingGuild) navigate(pendingGuild); setPendingGuild(null); }}>저장하지 않고 이동</Button>
            <Button variant="cta" className="min-h-11" loading={savingBeforeSwitch} onClick={() => void saveAndSwitch()}>저장하고 이동</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
