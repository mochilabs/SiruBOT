"use client";

import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Menu } from "lucide-react";

import { Button } from "@/components/ui/button";

export const NAVBAR_CONTEXT_SLOT_ID = "navbar-context-slot";
export const NAVBAR_MENU_SLOT_ID = "navbar-menu-slot";

function useSlot(id: string) {
	const [slot, setSlot] = useState<HTMLElement | null>(null);
	useEffect(() => {
		setSlot(document.getElementById(id));
	}, [id]);
	return slot;
}

/** Renders page-specific content (the server switcher) inside the navbar, next to the logo. */
export function NavbarContextPortal({ children }: { children: ReactNode }) {
	const slot = useSlot(NAVBAR_CONTEXT_SLOT_ID);
	return slot ? createPortal(children, slot) : null;
}

/** Feature-menu button in the navbar's right slot between md and the pane (expanded) breakpoint; below md the dock's 메뉴 tab opens the menu instead. */
export function NavbarMenuButton({ label, onClick }: { label: string; onClick: () => void }) {
	const slot = useSlot(NAVBAR_MENU_SLOT_ID);
	if (!slot) return null;
	return createPortal(
		<Button
			variant="icon"
			aria-label={label}
			title={label}
			onClick={onClick}
			className="size-11 rounded-control bg-surface-1 text-muted-foreground shadow-control-boundary hover:text-foreground max-md:hidden expanded:hidden"
		>
			<Menu size={18} aria-hidden />
		</Button>,
		slot,
	);
}
