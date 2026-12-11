"use client";

import type { ReactNode } from "react";
import Image from "next/image";

import { SiruIcon } from "@/components/home/siru-icon";
import { cn } from "@/lib/utils";

export const COMMAND_MENTION = "whitespace-nowrap bg-discord-primary/15 px-1 rounded-sm font-semibold text-discord-light";

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export function EqualizerBars({ playing }: { playing: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-3 items-end gap-[2px] transition-opacity duration-base",
        playing ? "opacity-90" : "opacity-35",
      )}
    >
      <span className="h-[5px] w-[2px] rounded-full bg-discord-voice" />
      <span className="h-[10px] w-[2px] rounded-full bg-discord-voice" />
      <span className="h-[7px] w-[2px] rounded-full bg-discord-voice" />
    </span>
  );
}

export function Container({ children }: { children: ReactNode }) {
  return (
    <div className="relative w-full max-w-lg overflow-hidden rounded-control bg-discord-embed py-3.5 pl-4 pr-3.5 shadow-sm">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary-control" />
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

export function Section({ children, thumbnail }: { children: ReactNode; thumbnail?: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
      {thumbnail ? (
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-control-inner shadow-sm">
          <Image src={thumbnail} alt="" fill loading="eager" className="object-cover" sizes="64px" unoptimized />
        </div>
      ) : null}
    </div>
  );
}

export function Subtext({ children }: { children: ReactNode }) {
  return <p className="text-2xs leading-snug text-discord-text-muted">{children}</p>;
}

export function Heading({ children }: { children: ReactNode }) {
  return <p className="text-sm font-bold leading-snug text-discord-text">{children}</p>;
}

export function TrackTitle({ children }: { children: ReactNode }) {
  return <span className="underline decoration-discord-text/20 underline-offset-2">{children}</span>;
}

export function Separator() {
  return <div className="h-px bg-discord-btn-active/70" />;
}

export function Footer({ left, right }: { left: ReactNode; right?: string }) {
  return (
    <div className="flex items-center justify-between text-2xs text-discord-text-muted">
      <span className="inline-flex items-center gap-2">{left}</span>
      {right ? <span>{right}</span> : null}
    </div>
  );
}

export function NodeMeta() {
  return (
    <>
      <span className="inline-flex items-center gap-1">
        <SiruIcon name="radioWave" size={12} />
        음성 서버-1
      </span>
      <span className="inline-flex items-center gap-1">
        <SiruIcon name="volumeUp" size={12} />
        100%
      </span>
    </>
  );
}

export function DiscordButton({
  children,
  target,
  pressed,
  active,
  label,
  onClick,
  className,
}: {
  children: ReactNode;
  target?: boolean;
  pressed?: boolean;
  active?: boolean;
  label: string;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-target={target ? "" : undefined}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-control-inner px-2.5 text-2xs font-semibold text-discord-text transition-[background-color,transform] duration-fast hover:bg-discord-btn-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:min-h-8 sm:min-w-9",
        pressed || active
          ? "bg-discord-btn-hover ring-1 ring-primary-control/60"
          : "bg-discord-btn-active",
        pressed && "scale-95",
        className,
      )}
    >
      {children}
    </button>
  );
}
