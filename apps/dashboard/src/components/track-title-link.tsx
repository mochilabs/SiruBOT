"use client";

import { useState } from "react";

import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { cn } from "@/lib/utils";

interface TrackTitleLinkProps {
	url: string | null | undefined;
	title: string;
	className?: string;
}

function hostOf(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
}

// The link's ::after covers the nearest `relative` ancestor, so the whole row opens the track.
// Controls inside the row must sit above it with `relative z-10`.
// A plain click asks first, so a tap while scrolling on mobile never leaves the page by accident;
// modifier and middle clicks keep the browser's own new-tab behaviour.
export function TrackTitleLink({ url, title, className }: TrackTitleLinkProps) {
	const [confirming, setConfirming] = useState(false);
	// Track URLs come from Lavalink metadata and user playlists, so only http(s) may become a link.
	const safeUrl = url && /^https?:\/\//i.test(url) ? url : null;
	if (!safeUrl) return <span className={cn("block truncate", className)}>{title}</span>;

	const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		setConfirming(true);
	};

	const openTrack = () => {
		setConfirming(false);
		window.open(safeUrl, "_blank", "noopener,noreferrer");
	};

	return (
		<>
			<a
				href={safeUrl}
				target="_blank"
				rel="noopener noreferrer"
				title={`${title} 듣기`}
				onClick={handleClick}
				className={cn(
					"block truncate transition-colors duration-fast after:absolute after:inset-0 after:rounded-row focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring group-hover/track:text-primary-text",
					className,
				)}
			>
				{title}
			</a>
			<ConfirmDialog
				open={confirming}
				title="외부 링크 열기"
				onClose={() => setConfirming(false)}
				onConfirm={openTrack}
				confirmLabel="열기"
				variant="primary"
			>
				<span className="block truncate text-foreground">{title}</span>
				<span className="block">{`${hostOf(safeUrl)}로 이동해요.`}</span>
			</ConfirmDialog>
		</>
	);
}
