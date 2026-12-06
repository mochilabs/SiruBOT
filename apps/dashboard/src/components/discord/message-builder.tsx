"use client";

import type { ReactNode } from "react";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import { COLOR_PRESETS, ColorPicker } from "@/components/ui/color-picker";
import { cn, radioArrowKeyDown } from "@/lib/utils";

export type MessageLayout = "container" | "components";

export interface MessageStyle {
  layout: MessageLayout;
  /** `null` means the bot's default accent. */
  accentColor: string | null;
}

const LAYOUT_OPTIONS: readonly { value: MessageLayout; label: string; hint: string }[] = [
  { value: "container", label: "컨테이너", hint: "강조색 테두리로 묶어요" },
  { value: "components", label: "컴포넌트 목록", hint: "꾸밈 없이 나열해요" },
];
const LAYOUT_VALUES = LAYOUT_OPTIONS.map((option) => option.value);

export const DEFAULT_MESSAGE_ACCENT = "#ffdaff";

/** A fixed palette for features whose accent is stored as a named color, not a hex. */
export interface AccentOption {
  value: string;
  label: string;
}

export interface MessageAuthor {
  name: string;
  avatarUrl?: string;
}

const BOT_AUTHOR: MessageAuthor = { name: "시루봇", avatarUrl: "/images/siru-profile.png" };

function LayoutThumb({ layout, accent }: { layout: MessageLayout; accent: string }) {
  const lines = (
    <span className="flex flex-col gap-1">
      <span className="h-1.5 w-8 rounded-full bg-muted-foreground/50" />
      <span className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
      <span className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
    </span>
  );
  return (
    <span aria-hidden className="flex h-12 w-16 shrink-0 items-center justify-center rounded-control bg-discord-embed">
      {layout === "container" ? (
        <span className="rounded-[4px] border-l-[3px] bg-surface-2 px-1.5 py-1" style={{ borderColor: accent }}>
          {lines}
        </span>
      ) : (
        lines
      )}
    </span>
  );
}

function AccentSwatches({
  options,
  value,
  disabled,
  onPick,
}: {
  options: readonly AccentOption[];
  value: string;
  disabled: boolean;
  onPick: (color: string) => void;
}) {
  const values = options.map((option) => option.value);
  return (
    <div role="radiogroup" aria-label="강조색" className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            onKeyDown={radioArrowKeyDown(values, value, onPick)}
            onClick={() => onPick(option.value)}
            className={cn(
              "flex h-8 items-center gap-2 rounded-full px-3 text-xs transition-colors duration-fast pointer-coarse:min-h-11",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              checked ? "bg-surface-3 text-foreground" : "text-muted-foreground hover:bg-surface-2",
            )}
          >
            <span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: option.value }} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function MessageStylePicker({
  value,
  onChange,
  defaultAccent = DEFAULT_MESSAGE_ACCENT,
  allowLayout = true,
  allowDefaultAccent = true,
  accentOptions,
  disabled = false,
}: {
  value: MessageStyle;
  onChange: (next: MessageStyle) => void;
  defaultAccent?: string;
  allowLayout?: boolean;
  allowDefaultAccent?: boolean;
  accentOptions?: readonly AccentOption[];
  disabled?: boolean;
}) {
  const accent = value.accentColor ?? defaultAccent;
  const showAccent = value.layout === "container";

  return (
    <div className="flex flex-col gap-5">
      {allowLayout && (
        <div className="flex flex-col gap-2">
          <span id="message-layout-label" className="text-sm font-medium text-foreground">
            레이아웃
          </span>
          <div role="radiogroup" aria-labelledby="message-layout-label" className="grid gap-2 sm:grid-cols-2">
            {LAYOUT_OPTIONS.map((option) => {
              const checked = value.layout === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked ? 0 : -1}
                  disabled={disabled}
                  onKeyDown={radioArrowKeyDown(LAYOUT_VALUES, value.layout, (key) =>
                    onChange({ ...value, layout: key as MessageLayout }),
                  )}
                  onClick={() => onChange({ ...value, layout: option.value })}
                  className={cn(
                    "flex items-center gap-3 rounded-control p-2 pr-3 text-left transition-colors duration-fast pointer-coarse:min-h-11",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                    checked ? "bg-surface-2 shadow-control-boundary" : "hover:bg-surface-2",
                  )}
                >
                  <LayoutThumb layout={option.value} accent={accent} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{option.label}</span>
                    <span className="block text-xs text-muted-foreground/70">{option.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {showAccent && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-foreground">강조색</span>
            {allowDefaultAccent && (
              <Button
                variant="state-toggle"
                size="xs"
                active={value.accentColor === null}
                disabled={disabled}
                onClick={() => onChange({ ...value, accentColor: null })}
              >
                봇 기본색
              </Button>
            )}
          </div>
          {accentOptions ? (
            <AccentSwatches options={accentOptions} value={accent} disabled={disabled} onPick={(color) => onChange({ ...value, accentColor: color })} />
          ) : (
            <ColorPicker
              value={accent}
              label="강조색"
              disabled={disabled}
              presets={[defaultAccent, ...COLOR_PRESETS]}
              onChange={(color) => onChange({ ...value, accentColor: color })}
            />
          )}
        </div>
      )}
    </div>
  );
}

export function DiscordMessagePreview({
  style,
  defaultAccent = DEFAULT_MESSAGE_ACCENT,
  author = BOT_AUTHOR,
  children,
}: {
  style: MessageStyle;
  defaultAccent?: string;
  author?: MessageAuthor;
  children: ReactNode;
}) {
  const accent = style.accentColor ?? defaultAccent;
  return (
    <div className="rounded-card border border-border-subtle bg-discord-embed px-4 py-3">
      <div className="flex gap-2.5">
        {author.avatarUrl ? (
          <Image src={author.avatarUrl} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-full object-cover" />
        ) : (
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-discord-light text-sm font-semibold text-white">
            {author.name.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm">
            <span className="font-semibold text-discord-text">{author.name}</span>
            <span className="rounded-[3px] bg-discord-light px-1 text-3xs font-semibold leading-4 text-white">앱</span>
            <span className="text-2xs text-discord-text-muted">오늘 오후 9:41</span>
          </p>
          <div className="mt-1.5">
            {style.layout === "container" ? (
              <div
                className="flex flex-col gap-2 rounded-control border-l-4 bg-discord-btn-active/40 p-3"
                style={{ borderColor: accent }}
              >
                {children}
              </div>
            ) : (
              <div className="flex flex-col gap-2">{children}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Controls on the left, a live Discord preview on the right; the preview leads on mobile. */
export function MessageBuilder({
  style,
  onStyleChange,
  defaultAccent,
  allowLayout,
  allowDefaultAccent,
  accentOptions,
  showStyle = true,
  author,
  disabled,
  fields,
  preview,
}: {
  style: MessageStyle;
  onStyleChange: (next: MessageStyle) => void;
  defaultAccent?: string;
  allowLayout?: boolean;
  allowDefaultAccent?: boolean;
  accentOptions?: readonly AccentOption[];
  /** `false` for features that send plain messages and only gain the preview. */
  showStyle?: boolean;
  author?: MessageAuthor;
  disabled?: boolean;
  fields?: ReactNode;
  preview: ReactNode;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-6 max-lg:order-2">
        {fields && <div className="flex flex-col gap-4">{fields}</div>}
        {showStyle && (
          <div className={cn(fields && "border-t border-border-subtle pt-5")}>
            <MessageStylePicker
              value={style}
              onChange={onStyleChange}
              defaultAccent={defaultAccent}
              allowLayout={allowLayout}
              allowDefaultAccent={allowDefaultAccent}
              accentOptions={accentOptions}
              disabled={disabled}
            />
          </div>
        )}
      </div>
      <div className="min-w-0 max-lg:order-1 lg:sticky lg:top-24 lg:self-start">
        <p className="mb-2 text-xs text-muted-foreground/70">미리보기</p>
        <DiscordMessagePreview style={style} defaultAccent={defaultAccent} author={author}>
          {preview}
        </DiscordMessagePreview>
      </div>
    </div>
  );
}
