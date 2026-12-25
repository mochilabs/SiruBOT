"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { ChevronDown, CornerUpLeft, Eye, Volume2 } from "lucide-react";

import { cn } from "@/lib/utils";

export const COMMAND_MENTION =
  "whitespace-nowrap bg-discord-primary/15 px-1 rounded-sm font-semibold text-discord-light";

/** Bot app emoji, served from the same art the bot uploads (`resources/emoji_replacement`). */
export type BotEmojiName =
  | "arrow_back"
  | "arrow_forward"
  | "artist"
  | "calendar"
  | "cd"
  | "globe"
  | "inbox_tray"
  | "pin"
  | "clipboard"
  | "dice"
  | "fire"
  | "hourglass"
  | "music_note"
  | "music_notes"
  | "pause"
  | "play"
  | "queue"
  | "radio_wave"
  | "repeat"
  | "repeat_off"
  | "repeat_one"
  | "scroll"
  | "sparkle"
  | "stop"
  | "success"
  | "tools"
  | "trash"
  | "user"
  | "volume_up"
  | `pb_${"start" | "mid" | "mid_end" | "end"}_${"empty" | "half" | "filled"}`;

/** Discord draws custom emoji in a 1.375em square, so they scale with the line they sit in. */
export function Emoji({
  name,
  className,
}: {
  name: BotEmojiName;
  className?: string;
}) {
  return (
    <Image
      src={`/images/icons/${name}.png`}
      alt=""
      width={22}
      height={22}
      aria-hidden
      loading="eager"
      unoptimized
      className={cn(
        "inline-block size-[1.375em] object-contain align-[-0.35em]",
        className,
      )}
    />
  );
}

/** Same cell rule as `emojiProgressBar` in `packages/utils`: 5 cells, two steps each. */
const PROGRESS_CELLS = 5;
const STEPS_PER_CELL = 2;

export function EmojiProgressBar({ ratio }: { ratio: number }) {
  const steps = Math.round(
    Math.min(1, Math.max(0, ratio)) * PROGRESS_CELLS * STEPS_PER_CELL,
  );
  const stateOf = (i: number) => {
    const cellSteps = steps - i * STEPS_PER_CELL;
    if (cellSteps >= STEPS_PER_CELL) return "filled" as const;
    if (cellSteps === STEPS_PER_CELL - 1) return "half" as const;
    return "empty" as const;
  };
  return (
    <span className="inline-flex align-[-0.35em]" aria-hidden>
      {Array.from({ length: PROGRESS_CELLS }, (_, i) => {
        const state = stateOf(i);
        const restEmpty = Array.from(
          { length: PROGRESS_CELLS - 1 - i },
          (_, k) => stateOf(i + 1 + k),
        ).every((s) => s === "empty");
        const midEnd =
          state !== "empty" && i > 0 && i < PROGRESS_CELLS - 1 && restEmpty;
        const kind =
          i === 0
            ? "start"
            : i === PROGRESS_CELLS - 1
              ? "end"
              : midEnd
                ? "mid_end"
                : "mid";
        return (
          <Emoji
            key={i}
            name={`pb_${kind}_${state}`}
            className="align-baseline"
          />
        );
      })}
    </span>
  );
}

/** `formatTime` in `packages/utils`: zero-padded `mm:ss`. */
export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

/** `formatTimeToKorean` in `packages/utils`. */
export function formatKoreanDuration(total: number): string {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = Math.floor(total % 60);
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}시간`);
  if (minutes > 0 || hours > 0) parts.push(`${minutes}분`);
  if (seconds > 0 || (hours === 0 && minutes === 0)) parts.push(`${seconds}초`);
  return parts.join(" ");
}

/** A Components V2 container: accent bar on the left, components stacked 8px apart. */
export function Container({
  children,
  accent,
}: {
  children: ReactNode;
  accent?: string | null;
}) {
  return (
    <div className="relative w-full max-w-lg overflow-hidden rounded-control bg-discord-embed py-3.5 pl-4 pr-3.5">
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 left-0 w-1",
          !accent && "bg-primary-control",
        )}
        style={accent ? { backgroundColor: accent } : undefined}
      />
      <div className="space-y-2">{children}</div>
    </div>
  );
}

export function Section({
  children,
  thumbnail,
}: {
  children: ReactNode;
  thumbnail?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-0.5">{children}</div>
      {thumbnail ? (
        <div className="relative size-16 shrink-0 overflow-hidden rounded-control-inner">
          <Image
            src={thumbnail}
            alt=""
            fill
            loading="eager"
            className="object-cover"
            sizes="64px"
            unoptimized
          />
        </div>
      ) : null}
    </div>
  );
}

/** A plain markdown line. */
export function Line({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "min-h-[1em] text-sm leading-snug text-discord-text",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** `### heading` */
export function H3({ children }: { children: ReactNode }) {
  return (
    <p className="text-base font-bold leading-snug text-discord-text">
      {children}
    </p>
  );
}

/** `-# subtext` */
export function Subtext({ children }: { children: ReactNode }) {
  return (
    <p className="text-2xs leading-snug text-discord-text-muted">{children}</p>
  );
}

export function MdLink({ children }: { children: ReactNode }) {
  return <span className="text-discord-light hover:underline">{children}</span>;
}

export function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-sm bg-discord-btn-active px-1 py-px font-mono text-[0.85em]">
      {children}
    </code>
  );
}

export function UserMention({ children }: { children: ReactNode }) {
  return <span className={COMMAND_MENTION}>@{children}</span>;
}

export function VoiceMention({ children }: { children: ReactNode }) {
  return (
    <span
      className={cn(
        COMMAND_MENTION,
        "inline-flex items-center gap-0.5 align-bottom",
      )}
    >
      <Volume2 size={11} aria-hidden />
      {children}
    </span>
  );
}

export function RoleMention({
  color,
  children,
}: {
  color: string;
  children: ReactNode;
}) {
  return (
    <span
      className="whitespace-nowrap rounded-sm px-1 font-semibold"
      style={{ color, backgroundColor: `${color}26` }}
    >
      @{children}
    </span>
  );
}

/** Separator without a divider: the bot's `createSeparator().setDivider(false)` spacing. */
export function Spacer() {
  return <div aria-hidden className="h-0.5" />;
}

export function Gallery({
  src,
  alt,
  width,
  height,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
}) {
  return (
    <div
      className="relative w-full max-w-sm overflow-hidden rounded-control-inner"
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      <Image
        src={src}
        alt={alt}
        fill
        loading="eager"
        className="object-cover"
        sizes="(min-width: 1024px) 480px, 90vw"
        unoptimized
      />
    </div>
  );
}

/** Footer Discord adds under a message only the person who ran the command can see. */
export function EphemeralNote() {
  return (
    <p className="flex items-center gap-1 text-2xs text-discord-text-muted">
      <Eye size={12} aria-hidden />
      나만 볼 수 있어요 ·{" "}
      <span className="text-discord-light">메시지 닫기</span>
    </p>
  );
}

/** The quote bar Discord draws above a reply to a button press. */
export function ReplyBar({
  author,
  children,
}: {
  author: string;
  children: ReactNode;
}) {
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-2xs text-discord-text-muted">
      <CornerUpLeft size={12} className="shrink-0" aria-hidden />
      <span className="shrink-0 font-semibold text-discord-text">{author}</span>
      <span className="truncate">{children}</span>
    </p>
  );
}

export type DiscordButtonTone = "secondary" | "primary" | "success" | "danger";

const TONE_CLASSES: Record<DiscordButtonTone, string> = {
  secondary:
    "bg-discord-btn-active text-discord-text hover:bg-discord-btn-hover",
  primary: "bg-discord-primary text-white hover:brightness-110",
  success: "bg-success text-white hover:brightness-110",
  danger: "bg-destructive text-white hover:brightness-110",
};

export function DiscordButton({
  children,
  target,
  pressed,
  active,
  disabled,
  tone = "secondary",
  label,
  onClick,
  className,
}: {
  children: ReactNode;
  target?: boolean;
  pressed?: boolean;
  active?: boolean;
  disabled?: boolean;
  tone?: DiscordButtonTone;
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
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-control-inner px-2.5 text-xs font-semibold transition-[background-color,filter,transform] duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:min-h-8 sm:min-w-9",
        TONE_CLASSES[tone],
        (pressed || active) && "ring-1 ring-primary-control/60",
        pressed && "scale-95",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function SelectMenu({
  children,
  placeholder,
  target,
  pressed,
  onClick,
}: {
  children?: ReactNode;
  placeholder: string;
  target?: boolean;
  pressed?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      data-target={target ? "" : undefined}
      aria-label={placeholder}
      onClick={onClick}
      className={cn(
        "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-control-inner border border-discord-btn-active bg-discord-bg px-3 text-left text-xs transition-[border-color,transform] duration-fast hover:border-discord-btn-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9",
        pressed && "scale-[0.99] border-primary-control/60",
      )}
    >
      <span
        className={cn(
          "min-w-0 truncate",
          children ? "text-discord-text" : "text-discord-text-muted",
        )}
      >
        {children ?? placeholder}
      </span>
      <ChevronDown
        size={14}
        className="shrink-0 text-discord-text-muted"
        aria-hidden
      />
    </button>
  );
}

export function ButtonRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {children}
    </div>
  );
}
