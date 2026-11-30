"use client";

import { type ReactNode,useEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

interface ResponsiveModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	footer: ReactNode;
	children: ReactNode;
	dialogClassName?: string;
	sheetClassName?: string;
}

export function ResponsiveModal({ open, onOpenChange, title, footer, children, dialogClassName, sheetClassName }: ResponsiveModalProps) {
	const liveDesktop = useMediaQuery("(min-width: 640px)");
	// Dialog and Sheet are different trees, so swapping them while open remounts the children
	// (focus and caret lost). Latch the layout while open and follow the viewport when closed.
	const [isDesktop, setIsDesktop] = useState(liveDesktop);
	const settledRef = useRef(false);
	useEffect(() => {
		if (!open || !settledRef.current) setIsDesktop(liveDesktop);
		settledRef.current = true;
	}, [open, liveDesktop]);

	if (isDesktop) {
		return (
			<Dialog open={open} onOpenChange={onOpenChange}>
				<DialogContent className={dialogClassName}>
					<DialogHeader className="min-w-0 pr-8">
						<DialogTitle className="truncate">{title}</DialogTitle>
					</DialogHeader>
					{children}
					<DialogFooter>{footer}</DialogFooter>
				</DialogContent>
			</Dialog>
		);
	}

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent
				side="bottom"
				className={cn("max-h-[85dvh] gap-3 overflow-hidden rounded-t-dialog pb-[max(1rem,env(safe-area-inset-bottom))]", sheetClassName)}
			>
				<SheetHeader className="px-4 pt-5 pb-0">
					<SheetTitle>{title}</SheetTitle>
				</SheetHeader>
				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">{children}</div>
				<SheetFooter className="mt-0 flex-row justify-end gap-2 px-4 py-0">{footer}</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}
