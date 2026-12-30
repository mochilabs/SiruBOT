"use client";

import { Fragment, useRef, useState } from "react";
import type { GreetingCardKind } from "@sirubot/utils/birthdayCelebration";
import type { GreetingConfig } from "@sirubot/utils/memberGreeting";
import { ImagePlus, Pencil } from "lucide-react";

import { DiscordMessagePreview } from "@/components/discord/message-builder";

import { TEMPLATE_MAX } from "./greeting-template-field";

const SAMPLE_USER = "철수";
const SAMPLE_MEMBER_COUNT = "123";
const MENTION = `@${SAMPLE_USER}`;

function sampleContent(template: string, guildName: string): string {
  return template
    .replaceAll("{유저}", MENTION)
    .replaceAll("{유저이름}", SAMPLE_USER)
    .replaceAll("{서버}", guildName || "이 서버")
    .replaceAll("{멤버수}", SAMPLE_MEMBER_COUNT);
}

function WithMentions({ text }: { text: string }) {
  const pieces = text.split(MENTION);
  return (
    <>
      {pieces.map((piece, idx) => (
        <Fragment key={idx}>
          {idx > 0 && (
            <span className="rounded-[3px] bg-discord-primary/30 px-0.5 font-medium text-discord-text">
              {MENTION}
            </span>
          )}
          {piece}
        </Fragment>
      ))}
    </>
  );
}

interface GreetingMessageMockupProps {
  kind: GreetingCardKind;
  config: GreetingConfig;
  guildName: string;
  defaultAccent: string;
  cardSrc: string | null;
  avatarSrc: string | null;
  disabled: boolean;
  onTemplateChange: (template: string) => void;
  onEditCard: () => void;
}

const EDITABLE =
  "group/edit relative -mx-1.5 rounded-control-inner px-1.5 py-0.5 text-left transition-colors duration-fast hover:bg-discord-btn-active/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none";
const HINT_ICON =
  "shrink-0 text-discord-text-muted opacity-0 transition-opacity duration-fast group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100 pointer-coarse:opacity-100";

/**
 * Mirrors the bot's test greeting (apps/bot greeting view): test header, text (with the member's avatar when
 * there is no card), card image. The text edits in place and the card opens the image editor, like the bot profile card.
 */
export function GreetingMessageMockup({
  kind,
  config,
  guildName,
  defaultAccent,
  cardSrc,
  avatarSrc,
  disabled,
  onTemplateChange,
  onEditCard,
}: GreetingMessageMockupProps) {
  const [editing, setEditing] = useState(false);
  const before = useRef("");
  const content = sampleContent(config.template.trim(), guildName);
  const withCard = config.useImage && Boolean(config.image);

  const startEditing = () => {
    before.current = config.template;
    setEditing(true);
  };

  return (
    <DiscordMessagePreview
      style={{ layout: config.layout, accentColor: config.accentColor }}
      defaultAccent={defaultAccent}
    >
      <p className="text-xs text-discord-text-muted">
        관리자 확인용이에요. 실제 {kind === "welcome" ? "환영" : "작별"}{" "}
        메시지에는 이 줄이 없어요.
      </p>
      <div className="flex items-start gap-3">
        {editing ? (
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <textarea
              autoFocus
              disabled={disabled}
              value={config.template}
              maxLength={TEMPLATE_MAX}
              rows={Math.min(
                6,
                Math.max(2, config.template.split("\n").length),
              )}
              aria-label="인사 문구"
              onChange={(event) => onTemplateChange(event.target.value)}
              onBlur={() => setEditing(false)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  onTemplateChange(before.current);
                  setEditing(false);
                }
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey))
                  setEditing(false);
              }}
              className="w-full resize-none rounded-control-inner bg-input px-2 py-1.5 text-sm leading-relaxed text-foreground outline-none ring-2 ring-ring disabled:cursor-not-allowed disabled:opacity-60"
            />
            <span className="text-2xs text-discord-text-muted">
              {config.template.length}/{TEMPLATE_MAX}, {"{유저}"} {"{유저이름}"}{" "}
              {"{서버}"} {"{멤버수}"}를 쓸 수 있어요
            </span>
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={startEditing}
            aria-label="인사 문구 바꾸기"
            className={`${EDITABLE} flex min-w-0 flex-1 items-start gap-2`}
          >
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-discord-text">
              {content ? (
                <WithMentions text={content} />
              ) : (
                <span className="text-discord-text-muted">
                  문구를 눌러 입력해 주세요
                </span>
              )}
            </span>
            <Pencil size={14} aria-hidden className={`${HINT_ICON} mt-1`} />
          </button>
        )}
        {!withCard && avatarSrc && (
          // eslint-disable-next-line @next/next/no-img-element -- Discord avatar URL, shown as-is like the bot's thumbnail
          <img
            src={avatarSrc}
            alt=""
            className="size-16 shrink-0 rounded-control object-cover"
          />
        )}
      </div>
      {withCard && (
        <button
          type="button"
          disabled={disabled}
          onClick={onEditCard}
          aria-label="카드 이미지 편집"
          className="group/edit relative w-full max-w-sm overflow-hidden rounded-control bg-discord-btn-active/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
          style={{ aspectRatio: "1200 / 675" }}
        >
          {cardSrc && (
            // eslint-disable-next-line @next/next/no-img-element -- data URL rendered in the browser
            <img
              src={cardSrc}
              alt=""
              className="size-full select-none object-cover"
              draggable={false}
            />
          )}
          <span className="absolute inset-0 grid place-items-center bg-black/45 text-sm font-semibold text-white opacity-0 transition-opacity duration-fast group-hover/edit:opacity-100 group-focus-visible/edit:opacity-100 pointer-coarse:hidden">
            <span className="flex items-center gap-1.5">
              <ImagePlus size={16} aria-hidden />
              이미지 편집
            </span>
          </span>
        </button>
      )}
    </DiscordMessagePreview>
  );
}
