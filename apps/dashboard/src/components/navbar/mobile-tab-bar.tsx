"use client";

import { type ComponentType, type ReactNode, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { LazyMotion, m, useReducedMotion } from "framer-motion";
import { Search } from "lucide-react";

import {
	ActivityPulseIcon,
	ChartBarsIcon,
	GridTilesIcon,
	ListMusicIcon,
	type TabIconProps,
	UserNodIcon
} from "@/components/motion/tab-icons";
import { M3_SPRING } from "@/components/motion/tokens";
import { MenuToggleIcon } from "@/components/motion/ui-icons";
import { SkeletonCircle } from "@/components/ui/skeleton";
import { discordAvatarUrl } from "@/lib/discord-cdn";
import { useLastServerHref } from "@/lib/last-server";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/store/use-ui-store";

import { useDockSearch } from "./dock-menu";
import { DOCK_SAVE_SLOT_ID, getNavHref, navLinks } from "./links";
import { handleNavPillClick, NavPendingReporter, useNavActivePath } from "./nav-pending";

type SessionStatus = "authenticated" | "unauthenticated" | "loading";

interface DockUser {
	name?: string | null;
	image?: string | null;
}

const tabIcons: Record<string, ComponentType<TabIconProps>> = {
	"/servers": GridTilesIcon,
	"/playlists": ListMusicIcon,
	"/track": ChartBarsIcon,
	"/shards": ActivityPulseIcon
};

const PROFILE_HREF = "/profile";

const loadLayoutFeatures = () => import("framer-motion").then((mod) => mod.domMax);

/** 독이 저장 행까지 포함해 실제로 차지하는 높이를 --dock-h로 알려, 위에 뜨는 바와 본문 여백이 따라오게 해요 */
function useDockHeightVar(ref: React.RefObject<HTMLElement | null>) {
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const root = document.documentElement;
		const update = () => {
			const height = el.offsetHeight;
			if (height > 0) root.style.setProperty("--dock-h", `${height}px`);
			else root.style.removeProperty("--dock-h");
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => {
			observer.disconnect();
			root.style.removeProperty("--dock-h");
		};
	}, [ref]);
}

function ProfileTabAvatar({ status, user, active }: { status: SessionStatus; user?: DockUser; active: boolean }) {
	if (status === "loading") return <SkeletonCircle size="size-6" className="relative" />;
	if (status !== "authenticated") return <UserNodIcon active={active} size={20} className="relative" />;

	const ring = active ? "ring-2 ring-accent-foreground" : "ring-1 ring-border-strong";
	if (user?.image) {
		return (
			<Image
				src={discordAvatarUrl(user.image)}
				alt=""
				width={24}
				height={24}
				className={cn("relative size-6 rounded-full object-cover", ring)}
			/>
		);
	}
	return (
		<span className={cn("relative flex size-6 items-center justify-center rounded-full bg-surface-3 text-2xs font-semibold text-foreground", ring)}>
			{(user?.name || "U").slice(0, 1)}
		</span>
	);
}

function DockButton({ label, icon, onClick }: { label: string; icon: ReactNode; onClick: () => void }) {
	return (
		<li className="min-w-0">
			<button
				type="button"
				onClick={onClick}
				aria-label={label}
				className="group flex h-full min-h-11 w-full touch-manipulation flex-col items-center justify-center gap-1 px-1 text-xs font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
			>
				<span aria-hidden className="relative flex h-8 w-14 items-center justify-center rounded-full transition-transform duration-fast group-active:scale-95">
					{icon}
				</span>
				<span className="max-w-full truncate">{label}</span>
			</button>
		</li>
	);
}

export function MobileTabBar({ status, user }: { status: SessionStatus; user?: DockUser }) {
	const serversHref = useLastServerHref();
	const reduce = useReducedMotion();
	const currentPath = useNavActivePath();
	const dockSearch = useDockSearch((state) => state.active);
	const openMenu = useDockSearch((state) => state.openMenu);
	const menuOpen = useDockSearch((state) => state.menuOpen);
	const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
	const dockRef = useRef<HTMLElement>(null);
	useDockHeightVar(dockRef);

	return (
		<LazyMotion features={loadLayoutFeatures}>
			<div
				aria-hidden
				className="pointer-events-none fixed inset-x-0 bottom-0 z-(--z-scrim) h-[calc(var(--bottom-chrome)+1rem)] bg-linear-to-t from-background/90 to-transparent md:hidden"
			/>
			<nav
				ref={dockRef}
				aria-label="주요 메뉴"
				data-site-chrome="bottom"
				className="fixed inset-x-(--dock-inset) bottom-[calc(var(--dock-inset)+env(safe-area-inset-bottom,0px))] z-(--z-float) mx-auto max-w-(--dock-max-w) overflow-hidden rounded-card shadow-lg glass-chrome md:hidden"
			>
				<div id={DOCK_SAVE_SLOT_ID} />
				<ul className="grid h-(--tabbar-h) grid-cols-5">
					{navLinks.map((link) => {
						if (dockSearch && link.href === "/servers") {
							return <DockButton key="dock-search" label="검색" icon={<Search size={20} />} onClick={() => setCommandPaletteOpen(true)} />;
						}
						if (openMenu && link.href === PROFILE_HREF) {
							return <DockButton key="dock-menu" label="메뉴" icon={<MenuToggleIcon open={menuOpen} size={20} />} onClick={openMenu} />;
						}
						const active = currentPath === link.href || currentPath.startsWith(`${link.href}/`);
						const isProfile = link.href === PROFILE_HREF;
						const Icon = tabIcons[link.href] ?? GridTilesIcon;
						const href = getNavHref(link.href === "/servers" ? { ...link, href: serversHref } : link, status);
						const label = isProfile && status === "unauthenticated" ? "로그인" : (link.shortLabel ?? link.label);
						return (
							<li key={link.href} className="min-w-0">
								<Link
									href={href}
									onClick={(event) => handleNavPillClick(href, event)}
									aria-current={active ? "page" : undefined}
									className={cn(
										"group flex h-full min-h-11 touch-manipulation flex-col items-center justify-center gap-1 px-1 text-xs transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
										active ? "font-semibold text-accent-foreground" : "font-medium text-muted-foreground hover:text-foreground"
									)}
								>
									<span
										aria-hidden
										className="relative flex h-8 w-14 items-center justify-center rounded-full transition-transform duration-fast group-active:scale-95"
									>
										{active && (
											<m.span
												layoutId="mobile-tab-pill"
												className="absolute inset-0 rounded-full bg-accent"
												transition={reduce ? { duration: 0 } : M3_SPRING.expressive.fastSpatial}
											/>
										)}
										{isProfile ? (
											<ProfileTabAvatar status={status} user={user} active={active} />
										) : (
											<Icon active={active} size={20} className="relative" />
										)}
									</span>
									<span className="max-w-full truncate">{label}</span>
									{href === link.href && <NavPendingReporter href={link.href} />}
								</Link>
							</li>
						);
					})}
				</ul>
			</nav>
		</LazyMotion>
	);
}
