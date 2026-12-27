"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Pages that belong to a Discord server, not to the dashboard, are shown without its menus. */
const BARE_PATH = /^\/verify\//;

export function SiteChrome({ children }: { children: ReactNode }) {
	return BARE_PATH.test(usePathname() ?? "") ? null : children;
}
