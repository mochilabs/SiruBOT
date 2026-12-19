"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { LogOut, Search, ShieldCheck } from "lucide-react";

import { ThemeSwitcher } from "@/components/theme-switcher";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useThemeToggle } from "@/hooks/use-theme-toggle";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { discordAvatarUrl } from "@/lib/discord-cdn";
import { useLastServerHref } from "@/lib/last-server";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/store/use-ui-store";

import { getNavHref, navLinks } from "./links";
import { useNavActivePath } from "./nav-pending";

/**
 * While mounted, wide screens drop the top navbar and the page's own sidebar carries the site chrome
 * (see `html[data-app-shell]` in globals.css). Narrow screens keep the navbar and dock as they are.
 */
export function useAppShell(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    root.dataset.appShell = "";
    return () => {
      delete root.dataset.appShell;
    };
  }, [enabled]);
}

const ROW = "flex w-full items-center gap-2.5 rounded-menu px-2.5 py-1.5 text-sm transition-colors duration-fast focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function SidebarBrand() {
  return (
    <Link href="/" className="flex min-h-11 items-center gap-2 rounded-control px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="relative size-7 shrink-0 overflow-hidden rounded-full">
        <Image src={SIRU_ASSETS.avatar} alt="" fill sizes="28px" className="object-cover" />
      </span>
      <span className="font-title translate-y-[0.1em] text-xl tracking-[-0.02em] text-foreground">시루봇</span>
    </Link>
  );
}

function ShellSiteLinks() {
  const { status } = useSession();
  const serversHref = useLastServerHref();
  const activePath = useNavActivePath();
  return (
    <nav aria-label="사이트" className="flex items-center gap-1">
      {navLinks.map((link) => {
        const href = getNavHref(link.href === "/servers" ? { ...link, href: serversHref } : link, status);
        const active = activePath === link.href || (link.href !== "/" && activePath.startsWith(`${link.href}/`));
        return (
          <Link
            key={link.label}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-menu px-3 py-1.5 text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Wide-screen top bar of the app shell, in the sidebar's tone: brand and site links in one row, then search,
 * theme and account. Its bottom line starts at the sidebar's edge so the bar and sidebar read as one surface.
 */
export function ShellTopBar() {
  return (
    <header className="sticky top-0 z-(--z-overlay) hidden h-(--navbar-h) items-center justify-between gap-4 bg-surface-1 after:absolute after:right-0 after:bottom-0 after:left-[calc(var(--pane-list)-1px)] after:h-px after:bg-border-subtle px-3 expanded:flex large:pr-12">
      <div className="flex min-w-0 items-center gap-6">
        <SidebarBrand />
        <ShellSiteLinks />
      </div>
      <ShellAccount />
    </header>
  );
}

/**
 * Rounds the inner corner where ShellTopBar meets the sidebar. Sits at the top of the content column and
 * stays under the bar while the page scrolls; the outward shadow paints the bar's colour outside the curve.
 */
export function ShellCorner() {
  return (
    <div aria-hidden className="pointer-events-none sticky top-(--navbar-h) z-(--z-overlay) hidden h-0 expanded:block">
      <div className="absolute -left-px -top-px size-(--radius-card) overflow-hidden">
        <div className="size-[calc(var(--radius-card)*2)] rounded-tl-card border-l border-t border-border-subtle shadow-[0_0_0_var(--radius-card)_var(--surface-1)]" />
      </div>
    </div>
  );
}

function ShellAccount() {
  const { data: session } = useSession();
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const { mounted, currentTheme, toggleTheme } = useThemeToggle();
  const user = session?.user;
  const themeButton = (
    <button
        type="button"
        onClick={toggleTheme}
        disabled={!mounted}
        aria-label={mounted ? (currentTheme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환") : "테마 전환"}
        className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-menu text-muted-foreground transition-colors duration-fast hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {mounted && <ThemeSwitcher theme={currentTheme === "light" ? "light" : "dark"} size={16} className="pointer-events-none" />}
      </button>
  );

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setCommandPaletteOpen(true)}
        aria-label="검색"
        title="명령 팔레트 (⌘K)"
        className="flex h-9 shrink-0 items-center gap-2 rounded-menu px-2.5 text-sm text-muted-foreground transition-colors duration-fast hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Search size={16} aria-hidden />
        <kbd aria-hidden className="inline-flex h-5 items-center rounded-control-inner bg-muted px-1.5 text-2xs font-medium text-foreground">⌘K</kbd>
      </button>
      {themeButton}
      {user && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<button type="button" aria-label="계정 메뉴" className={cn(ROW, "ml-1 w-auto max-w-48 text-foreground/80 hover:bg-surface-2")} />}
          >
            {user.image ? (
              <Image width={24} height={24} src={discordAvatarUrl(user.image)} alt="" className="size-6 shrink-0 rounded-full" />
            ) : (
              <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold">
                {(user.name || "U").slice(0, 1)}
              </span>
            )}
            <span className="min-w-0 truncate font-medium">{user.name}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem render={<Link href="/profile" />}>내 프로필</DropdownMenuItem>
            <DropdownMenuSeparator />
            {user.isAdmin && (
              <DropdownMenuItem render={<Link href="/admin" />} className="justify-between">
                관리자 패널
                <ShieldCheck />
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" className="justify-between" onClick={() => void signOut()}>
              로그아웃
              <LogOut />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
