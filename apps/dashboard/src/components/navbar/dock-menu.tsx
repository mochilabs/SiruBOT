"use client";

import { useEffect } from "react";
import { create } from "zustand";

interface DockMenu {
	label: string;
	onOpen: () => void;
}

export const useDockMenu = create<{ menu: DockMenu | null }>(() => ({ menu: null }));

/** While mounted, replaces the dock's "서버" tab with a button that opens this page's feature menu. */
export function DockMenuRegistration({ label, onOpen }: DockMenu) {
	useEffect(() => {
		useDockMenu.setState({ menu: { label, onOpen } });
		return () => useDockMenu.setState({ menu: null });
	}, [label, onOpen]);
	return null;
}
