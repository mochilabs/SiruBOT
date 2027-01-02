"use client";

import type { ReactNode } from "react";
import { ChevronRight, Search } from "lucide-react";

import { type LibraryTab, LibraryTabs } from "@/app/player/[id]/player-client";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

import { PlaylistPickHeader, type PlaylistPlayFlow, PlaylistPlaySelectedButton } from "./playlist-play-picker";

export function AddTrackTrigger({ open, blockedReason, onClick }: { open: boolean; blockedReason: string | null; onClick: () => void }) {
	return (
		<button
			type="button"
			aria-haspopup="dialog"
			aria-expanded={open}
			onClick={onClick}
			className="flex min-h-14 w-full items-center gap-3 rounded-control bg-surface-2 px-3 py-2 text-left transition-[background-color,transform] duration-fast hover:bg-surface-3 active:scale-[0.99] sm:hidden"
		>
			<Search size={16} aria-hidden className="shrink-0 text-muted-foreground" />
			<span className="min-w-0 flex-1">
				<span className="block text-sm font-semibold text-foreground">곡 추가</span>
				{blockedReason && <span className="block text-xs text-muted-foreground">{blockedReason}</span>}
			</span>
			<ChevronRight size={16} aria-hidden className="shrink-0 text-muted-foreground" />
		</button>
	);
}

export function AddTrackSheet({
	open,
	onOpenChange,
	searchForm,
	searchResults,
	tab,
	onTabChange,
	playlistFlow,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	searchForm: ReactNode;
	/** Takes the place of the tabs and their content while a search is on screen. */
	searchResults: ReactNode | null;
	tab: LibraryTab;
	onTabChange: (tab: LibraryTab) => void;
	playlistFlow: PlaylistPlayFlow;
	children: ReactNode;
}) {
	const picking = tab === "playlists" && playlistFlow.picking !== null;
	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent side="bottom" className="data-[side=bottom]:h-[85dvh] gap-0 overflow-hidden rounded-t-dialog">
				<SheetHeader className="shrink-0 px-4 pt-5 pb-3">
					<SheetTitle>곡 추가</SheetTitle>
				</SheetHeader>
				<div className="flex shrink-0 flex-col gap-3 px-4 pb-2 pt-1">
					{picking ? (
						<PlaylistPickHeader flow={playlistFlow} />
					) : (
						<>
							{searchForm}
							{!searchResults && <LibraryTabs value={tab} onChange={onTabChange} />}
						</>
					)}
				</div>
				<div
					key={picking ? "pick" : searchResults ? "search" : tab}
					className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
				>
					{picking ? children : (searchResults ?? children)}
				</div>
				{picking && (
					<div className="shrink-0 border-t border-border-subtle px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
						{playlistFlow.blockedReason && <p className="mb-2 text-sm text-muted-foreground">{playlistFlow.blockedReason}</p>}
						<PlaylistPlaySelectedButton flow={playlistFlow} />
					</div>
				)}
			</SheetContent>
		</Sheet>
	);
}
