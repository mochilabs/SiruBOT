"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { signIn, signOut, useSession } from "next-auth/react";
import { useTheme } from "next-themes";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { LogOut, Search, ShieldCheck } from "lucide-react";

import { M3_SPRING } from "@/components/motion/tokens";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { useLastServerHref } from "@/lib/last-server";
import { useUIStore } from "@/store/use-ui-store";

import { getNavHref, navLinks } from "./navbar/links";
import { MobileTabBar } from "./navbar/mobile-tab-bar";
import { handleNavPillClick, NavPendingReporter, useNavActivePath } from "./navbar/nav-pending";

export function Navbar() {
  const { data: session, status } = useSession();
  const serversHref = useLastServerHref();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const currentTheme = resolvedTheme ?? theme;
  const [mounted, setMounted] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const reduce = useReducedMotion();
  const profileRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);

  const scrolled = useUIStore((s) => s.scrolled);
  const updateScrollState = useUIStore((s) => s.updateScrollState);
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const handleScroll = () => updateScrollState(window.scrollY);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [updateScrollState]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && profileOpen) {
        setProfileOpen(false);
        profileTriggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [profileOpen]);

  const toggleTheme = () => {
    const nextTheme = currentTheme === "dark" ? "light" : "dark";
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduceMotion) {
      setTheme(nextTheme);
      return;
    }

    document.startViewTransition(() => {
      setTheme(nextTheme);
    });
  };

  const navContainerRef = useRef<HTMLDivElement>(null);
  const navRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);

  const activePath = useNavActivePath();
  const isActiveLink = useCallback(
    (href: string) => activePath === href || (href !== "/" && activePath.startsWith(`${href}/`)),
    [activePath],
  );

  const updateIndicator = useCallback(() => {
    const activeIndex = navLinks.findIndex((l) => isActiveLink(l.href));
    const el = activeIndex >= 0 ? navRefs.current[activeIndex] : null;
    if (el) {
      setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    } else {
      setIndicator(null);
    }
  }, [isActiveLink]);

  useEffect(() => {
    updateIndicator();
    const container = navContainerRef.current;
    const observer = container ? new ResizeObserver(updateIndicator) : null;
    if (container && observer) observer.observe(container);
    window.addEventListener("resize", updateIndicator);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateIndicator);
    };
  }, [updateIndicator]);

  return (
    <>
    <div
      data-site-chrome="top"
      className={`sticky top-0 z-(--z-overlay) flex flex-col border-b transition-colors duration-base ${scrolled
          ? "border-border-subtle bg-background"
          : "border-transparent bg-transparent"
        }`}
    >
      <nav className="h-[var(--navbar-h)] w-full shrink-0">
        <div className="mx-auto grid h-full w-full max-w-7xl grid-cols-[1fr_auto] items-center gap-2 px-4 sm:px-6 md:grid-cols-[auto_1fr_auto] lg:gap-4 lg:px-8">
          <Link href="/" className="group -ml-1 flex min-h-11 shrink-0 items-center gap-2 justify-self-start rounded-control px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <div className="relative w-8 h-8 rounded-full overflow-hidden shrink-0">
              <Image
                src={SIRU_ASSETS.avatar}
                alt="시루봇"
                fill
                sizes="32px"
                className="object-cover"
              />
            </div>
            <span className="font-title translate-y-[0.1em] text-2xl font-normal tracking-[-0.02em] text-foreground">시루봇</span>
          </Link>

          <div className="contents">
            <div ref={navContainerRef} className="relative hidden md:flex items-center gap-1 justify-self-start md:ml-4 lg:ml-6 lg:gap-2">
              {indicator && (
                // transform x로만 이동해요 — left/width를 애니메이션하면 레이어가
                // 매 프레임 재계산되며 텍스트가 세로로 겹쳐 보이는 잔상이 생겨요
                <m.div
                  className="absolute top-0 bottom-0 left-0 rounded-menu bg-primary-control/10 will-change-transform"
                  style={{ width: indicator.width }}
                  initial={false}
                  animate={{ x: indicator.left }}
                  transition={reduce ? { duration: 0 } : M3_SPRING.expressive.defaultSpatial}
                />
              )}
              {navLinks.map((link, i) => {
                const active = isActiveLink(link.href);
                const href = getNavHref(link.href === "/servers" ? { ...link, href: serversHref } : link, status);
                return (
                <Link
                  key={link.label}
                  ref={(el) => { navRefs.current[i] = el; }}
                  href={href}
                  onClick={(event) => handleNavPillClick(href, event)}
                  aria-current={active ? "page" : undefined}
                  className={`relative whitespace-nowrap px-2.5 py-2 rounded-menu text-sm font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:px-3.5 ${active
                      ? "text-primary-text"
                      : "text-muted-foreground hover:bg-primary-control/5 hover:text-primary-text"
                    }`}
                >
                  <span className="relative z-10">{link.label}</span>
                  {!href.startsWith("/api/") && <NavPendingReporter href={href} />}
                </Link>
                );
              })}
            </div>

            <div className="flex items-center gap-2 justify-self-end">
              <div className="flex items-center gap-2">
                <div className={`flex h-11 items-center overflow-hidden rounded-control bg-surface-1 shadow-control-boundary ${status === "authenticated" ? "max-md:hidden" : ""}`}>
                  <Button
                    variant="ghost"
                    onClick={() => setCommandPaletteOpen(true)}
                    title="명령 팔레트 (⌘K)"
                    aria-label="명령 팔레트 열기"
                    className="h-full min-w-11 gap-2 rounded-none rounded-l-control px-0 text-muted-foreground hover:bg-foreground/5 hover:text-foreground lg:px-3"
                  >
                    <Search size={16} />
                    <span className="hidden lg:inline text-sm">검색</span>
                    <kbd className="hidden lg:inline-flex h-5 items-center rounded-control-inner bg-muted px-1.5 text-2xs font-medium text-foreground">
                      ⌘K
                    </kbd>
                  </Button>
                  <div aria-hidden className="h-5 w-px bg-border" />
                  {/* 하이드레이션 전에도 44px 자리를 미리 그려 토글이 나중에 튀어오르지 않게 해요.
                      테마 아이콘은 localStorage 읽기 전에 확정할 수 없으니 mounted 전엔 비활성화. */}
                  <Button
                    variant="ghost"
                    onClick={toggleTheme}
                    disabled={!mounted}
                    aria-label={mounted ? (currentTheme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환") : "테마 전환"}
                    className="relative h-full w-11 overflow-hidden rounded-none rounded-r-control px-0 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                  >
                    {mounted && (
                      <ThemeSwitcher
                        theme={currentTheme === "light" ? "light" : "dark"}
                        size={18}
                        className="pointer-events-none"
                      />
                    )}
                  </Button>
                </div>
                {status === "authenticated" ? (
                  <div className="relative" ref={profileRef}>
                    <Button
                      ref={profileTriggerRef}
                      variant="ghost"
                      onClick={() => setProfileOpen(!profileOpen)}
                      aria-expanded={profileOpen}
                      aria-haspopup="menu"
                      className="-mr-2 h-auto gap-2 px-2 py-1.5 hover:bg-primary-control/5"
                    >
                      <ProfileAvatar image={session.user?.image} name={session.user?.name} />
                      <span className="hidden lg:block text-sm font-medium text-foreground/80 pl-1">
                        {session.user?.name}
                      </span>
                    </Button>

                    <AnimatePresence>
                      {profileOpen && (
                        <m.div
                          role="menu"
                          initial={{ opacity: 0, y: -6, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4, scale: 0.97 }}
                          transition={
                            reduce
                              ? { duration: 0 }
                              : {
                                  default: M3_SPRING.expressive.fastSpatial,
                                  opacity: M3_SPRING.expressive.fastEffects,
                                }
                          }
                          className="absolute right-0 mt-2 w-60 origin-top-right overflow-hidden rounded-menu bg-popover py-1 shadow-2xl z-(--z-overlay)"
                        >
                          <Link
                            role="menuitem"
                            href="/profile"
                            onClick={() => setProfileOpen(false)}
                            className="mx-1 flex items-center gap-3 rounded-control px-3 py-2.5 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast"
                          >
                            <ProfileAvatar image={session.user?.image} name={session.user?.name} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-bold text-foreground">{session.user?.name}</span>
                              <span className="block text-xs text-muted-foreground">내 프로필</span>
                            </span>
                          </Link>
                          <div className="h-px bg-border my-1 mx-2" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setProfileOpen(false);
                              setCommandPaletteOpen(true);
                            }}
                            className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium text-foreground/80 hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast md:hidden"
                          >
                            <span>검색</span>
                            <Search size={16} />
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={toggleTheme}
                            disabled={!mounted}
                            className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium text-foreground/80 hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast md:hidden"
                          >
                            <span>{currentTheme === "dark" ? "라이트 모드" : "다크 모드"}</span>
                            {mounted && <ThemeSwitcher theme={currentTheme === "light" ? "light" : "dark"} size={16} />}
                          </button>
                          <div className="h-px bg-border my-1 mx-2 md:hidden" />
                          {session.user?.isAdmin && (
                            <Link
                              role="menuitem"
                              href="/admin"
                              onClick={() => setProfileOpen(false)}
                              className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium text-foreground/80 hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast"
                            >
                              <span>관리자 패널</span>
                              <ShieldCheck size={16} />
                            </Link>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => signOut()}
                            className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium text-destructive/80 hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast"
                          >
                            <span>로그아웃</span>
                            <LogOut size={16} />
                          </button>
                        </m.div>
                      )}
                    </AnimatePresence>
                  </div>
                ) : status === "loading" ? (
                  <Skeleton.Line width="6rem" height="h-11" className="shrink-0" />
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => signIn("discord")}
                      className="h-11 px-4 sm:px-6 bg-surface-1 font-bold text-foreground/80 hover:bg-primary-control/10 hover:text-primary-text duration-base"
                    >
                      시작하기
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </nav>
    </div>

    <MobileTabBar status={status} />
    </>
  );
}

function ProfileAvatar({ image, name }: { image?: string | null; name?: string | null }) {
  if (image) {
    return <Image width={32} height={32} src={image} alt={name || "User"} className="size-8 shrink-0 rounded-full" />;
  }
  return (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-semibold text-muted-foreground">
      {(name || "U").slice(0, 1)}
    </span>
  );
}
