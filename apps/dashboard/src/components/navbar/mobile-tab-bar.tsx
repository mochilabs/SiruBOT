"use client";

import type { ComponentType } from "react";
import Link from "next/link";
import { LazyMotion, m, useReducedMotion } from "framer-motion";

import {
	ActivityPulseIcon,
	ChartBarsIcon,
	GridTilesIcon,
	ListMusicIcon,
	type TabIconProps,
	UserNodIcon
} from "@/components/motion/tab-icons";
import { SPRING_SNAPPY } from "@/components/motion/tokens";
import { useLastServerHref } from "@/lib/last-server";
import { cn } from "@/lib/utils";

import { getNavHref, navLinks } from "./links";
import { handleNavPillClick, NavPendingReporter, useNavActivePath } from "./nav-pending";

const tabIcons: Record<string, ComponentType<TabIconProps>> = {
	"/servers": GridTilesIcon,
	"/playlists": ListMusicIcon,
	"/track": ChartBarsIcon,
	"/profile": UserNodIcon,
	"/shards": ActivityPulseIcon
};

const loadLayoutFeatures = () => import("framer-motion").then((mod) => mod.domMax);

export function MobileTabBar({ status }: { status: "authenticated" | "unauthenticated" | "loading" }) {
	const serversHref = useLastServerHref();
	const reduce = useReducedMotion();
	const currentPath = useNavActivePath();

	return (
		<LazyMotion features={loadLayoutFeatures}>
			<nav
				aria-label="주요 메뉴"
				data-site-chrome="bottom"
				className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)-var(--safe-bottom-max))] z-(--z-float) rounded-t-card border-t border-border-subtle bg-surface-1 pb-(--safe-bottom-max) md:hidden"
			>
				<ul className="mx-auto flex h-[var(--tabbar-h)] max-w-md items-stretch">
					{navLinks.map((link) => {
						const active = currentPath === link.href || currentPath.startsWith(`${link.href}/`);
						const Icon = tabIcons[link.href] ?? GridTilesIcon;
						const href = getNavHref(link.href === "/servers" ? { ...link, href: serversHref } : link, status);
						return (
							<li key={link.label} className="min-w-0 flex-1">
								<Link
									href={href}
									onClick={(event) => handleNavPillClick(href, event)}
									aria-current={active ? "page" : undefined}
									className={cn(
										"group flex h-full min-h-11 touch-manipulation flex-col items-center justify-center gap-1 px-1 text-2xs transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
										active ? "font-semibold text-primary-text" : "font-medium text-muted-foreground hover:text-foreground"
									)}
								>
									<span
										aria-hidden
										className="relative flex h-8 w-14 items-center justify-center rounded-full transition-transform duration-fast group-active:scale-95"
									>
										{active && (
											<m.span
												layoutId="mobile-tab-pill"
												className="absolute inset-0 rounded-full bg-primary-control/15"
												transition={reduce ? { duration: 0 } : SPRING_SNAPPY}
											/>
										)}
										<Icon active={active} size={20} className="relative" />
									</span>
									<span className="max-w-full truncate">{link.label}</span>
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
