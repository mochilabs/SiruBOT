"use client";

import { useEffect } from "react";
import { create } from "zustand";

interface DockMenuState {
	active: boolean;
	openMenu: (() => void) | null;
	menuOpen: boolean;
}

export const useDockSearch = create<DockMenuState>(() => ({ active: false, openMenu: null, menuOpen: false }));

/**
 * While mounted, the page's feature menu takes over the mobile chrome: the dock's "서버" tab becomes search,
 * its "프로필" tab opens the feature menu, and the account avatar moves to the navbar next to the server switcher.
 */
export function DockSearchRegistration({ onOpenMenu, menuOpen }: { onOpenMenu: () => void; menuOpen: boolean }) {
	useEffect(() => {
		useDockSearch.setState({ active: true, openMenu: onOpenMenu });
		return () => useDockSearch.setState({ active: false, openMenu: null, menuOpen: false });
	}, [onOpenMenu]);
	useEffect(() => {
		useDockSearch.setState({ menuOpen });
	}, [menuOpen]);
	return null;
}
