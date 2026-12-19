"use client";

import { useEffect } from "react";
import { create } from "zustand";

interface DockMenuState {
	active: boolean;
	openMenu: (() => void) | null;
}

export const useDockSearch = create<DockMenuState>(() => ({ active: false, openMenu: null }));

/**
 * While mounted, the page's feature menu takes over the mobile chrome: the dock's "서버" tab becomes search,
 * its "프로필" tab opens the feature menu, and the account avatar moves to the navbar next to the server switcher.
 */
export function DockSearchRegistration({ onOpenMenu }: { onOpenMenu: () => void }) {
	useEffect(() => {
		useDockSearch.setState({ active: true, openMenu: onOpenMenu });
		return () => useDockSearch.setState({ active: false, openMenu: null });
	}, [onOpenMenu]);
	return null;
}
