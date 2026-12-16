"use client";

import { useEffect } from "react";
import { create } from "zustand";

export const useDockSearch = create<{ active: boolean }>(() => ({ active: false }));

/** While mounted, the page's feature menu owns the navbar's right icon, so the dock's "서버" tab becomes search. */
export function DockSearchRegistration() {
	useEffect(() => {
		useDockSearch.setState({ active: true });
		return () => useDockSearch.setState({ active: false });
	}, []);
	return null;
}
