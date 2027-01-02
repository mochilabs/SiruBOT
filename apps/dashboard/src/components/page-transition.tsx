"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { renderRouteSkeleton } from "@/components/navbar/nav-pending";
import { useNavPendingStore } from "@/store/use-nav-pending-store";

export const NAV_SKELETON_DELAY_MS = 120;

export function PageTransition({ children }: { children: React.ReactNode }) {
	const pathname = usePathname();
	const pendingHref = useNavPendingStore((s) => s.pendingHref);
	const targetHref = pendingHref && pendingHref !== pathname ? pendingHref : null;
	const [delayedHref, setDelayedHref] = useState<string | null>(null);

	useEffect(() => {
		if (!targetHref) {
			setDelayedHref(null);
			return;
		}
		const timer = setTimeout(() => setDelayedHref(targetHref), NAV_SKELETON_DELAY_MS);
		return () => clearTimeout(timer);
	}, [targetHref]);

	const skeleton = targetHref && delayedHref === targetHref ? renderRouteSkeleton(targetHref) : null;

	return (
		<>
			{/* The old page stays mounted so a cancelled navigation can show it again without a refetch. */}
			<div data-route-fade className="animate-page-in" hidden={Boolean(skeleton)}>
				{children}
			</div>
			{skeleton && (
				<div data-route-fade className="animate-page-in">
					{skeleton}
				</div>
			)}
		</>
	);
}
