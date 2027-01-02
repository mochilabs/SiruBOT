"use client";

import type { ImgHTMLAttributes, ReactNode } from "react";
import { useState } from "react";
import { Music } from "lucide-react";

import { cn } from "@/lib/utils";

export interface SafeArtworkProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt" | "children" | "referrerPolicy"> {
	src?: string | null;
	alt: string;
	className?: string;
	fallback?: ReactNode;
}

export function SafeArtwork({ src, alt, className, fallback, onError, ...imgProps }: SafeArtworkProps) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	const normalizedSrc = src?.trim() ? src.trim() : null;
	const failed = normalizedSrc === null || failedSrc === normalizedSrc;

	if (failed) {
		if (fallback !== undefined) {
			return <>{fallback}</>;
		}
		return (
			<span
				role={alt ? "img" : undefined}
				aria-label={alt || undefined}
				aria-hidden={alt ? undefined : true}
				className={cn(
					"flex shrink-0 items-center justify-center rounded-control bg-muted text-muted-foreground",
					className,
				)}
			>
				<Music className="size-4" aria-hidden />
			</span>
		);
	}

	return (
		// eslint-disable-next-line @next/next/no-img-element
		<img
			{...imgProps}
			src={normalizedSrc}
			alt={alt}
			referrerPolicy="no-referrer"
			className={cn("object-cover", className)}
			onError={(event) => {
				setFailedSrc(normalizedSrc);
				onError?.(event);
			}}
		/>
	);
}
