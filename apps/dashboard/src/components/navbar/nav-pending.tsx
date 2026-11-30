"use client";

import { type ComponentType, type MouseEvent, type ReactElement, useEffect } from "react";
import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

import PlayerLoading from "@/app/player/[id]/loading";
import PlaylistsLoading from "@/app/playlists/loading";
import ProfileLoading from "@/app/profile/loading";
import ServersLoading from "@/app/servers/(list)/loading";
import ServerDashboardLoading from "@/app/servers/[id]/loading";
import ShardsLoading from "@/app/shards/loading";
import TrackLoading from "@/app/track/loading";
import { useNavPendingStore } from "@/store/use-nav-pending-store";

const routeSkeletons: { pattern: RegExp; Skeleton: ComponentType }[] = [
	{ pattern: /^\/shards\/?$/, Skeleton: ShardsLoading },
	{ pattern: /^\/track\/?$/, Skeleton: TrackLoading },
	{ pattern: /^\/profile\/?$/, Skeleton: ProfileLoading },
	{ pattern: /^\/playlists\/?$/, Skeleton: PlaylistsLoading },
	{ pattern: /^\/servers\/?$/, Skeleton: ServersLoading },
	{ pattern: /^\/servers\/[^/]+\/?$/, Skeleton: ServerDashboardLoading },
	{ pattern: /^\/player\/[^/]+\/?$/, Skeleton: PlayerLoading },
];

export function renderRouteSkeleton(href: string): ReactElement | null {
	const path = href.split(/[?#]/)[0] ?? href;
	const route = routeSkeletons.find((entry) => entry.pattern.test(path));
	return route ? <route.Skeleton /> : null;
}

/** Must render inside a `<Link>`: publishes that link's pending navigation so the page can show its skeleton before the route commits. */
export function NavPendingReporter({ href }: { href: string }) {
	const { pending } = useLinkStatus();
	const setPending = useNavPendingStore((s) => s.setPending);

	useEffect(() => {
		setPending(href, pending);
	}, [href, pending, setPending]);

	useEffect(() => () => setPending(href, false), [href, setPending]);

	return null;
}

/** Link `onClick` for nav tabs: moves the active pill immediately, skipping clicks that won't navigate this tab (modifiers, non-primary button). */
export function handleNavPillClick(href: string, event: MouseEvent<HTMLAnchorElement>) {
	if (event.defaultPrevented || event.button !== 0) return;
	if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
	useNavPendingStore.getState().setPill(href);
}

/** Path the nav should highlight: the clicked tab, else the pending destination, else the committed route. */
export function useNavActivePath() {
	const pathname = usePathname();
	const pillHref = useNavPendingStore((s) => s.pillHref);
	const pendingHref = useNavPendingStore((s) => s.pendingHref);
	const setPill = useNavPendingStore((s) => s.setPill);

	useEffect(() => {
		setPill(null);
	}, [pathname, setPill]);

	// Signed-out tabs leave for Discord sign-in; a back-navigation restores this page from bfcache with the pill still set.
	useEffect(() => {
		const clearRestoredPill = (event: PageTransitionEvent) => {
			if (event.persisted) setPill(null);
		};
		window.addEventListener("pageshow", clearRestoredPill);
		return () => window.removeEventListener("pageshow", clearRestoredPill);
	}, [setPill]);

	return pillHref ?? pendingHref ?? pathname;
}
