"use client";

import { Fragment } from "react";
import type { GreetingCardKind } from "@sirubot/utils/birthdayCelebration";
import type { GreetingConfig } from "@sirubot/utils/memberGreeting";

import { DiscordMessagePreview } from "@/components/discord/message-builder";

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
          {idx > 0 && <span className="rounded-[3px] bg-discord-primary/30 px-0.5 font-medium text-discord-text">{MENTION}</span>}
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
}

/** Mirrors the bot's test greeting (apps/bot greeting view): test header, text (with the member's avatar when there is no card), card image. */
export function GreetingMessageMockup({ kind, config, guildName, defaultAccent, cardSrc, avatarSrc }: GreetingMessageMockupProps) {
  const content = sampleContent(config.template.trim(), guildName);
  const withCard = config.useImage && Boolean(config.image);

  return (
    <DiscordMessagePreview style={{ layout: config.layout, accentColor: config.accentColor }} defaultAccent={defaultAccent}>
      <p className="text-xs text-discord-text-muted">{kind === "welcome" ? "확인용 환영 메시지예요" : "확인용 작별 메시지예요"}</p>
      <div aria-hidden className="h-px bg-discord-text-muted/25" />
      {content && (
        <div className="flex items-start gap-3">
          <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-discord-text">
            <WithMentions text={content} />
          </p>
          {!withCard && avatarSrc && (
            // eslint-disable-next-line @next/next/no-img-element -- Discord avatar URL, shown as-is like the bot's thumbnail
            <img src={avatarSrc} alt="" className="size-16 shrink-0 rounded-control object-cover" />
          )}
        </div>
      )}
      {withCard && (
        <div className="w-full max-w-sm overflow-hidden rounded-control bg-discord-btn-active/40" style={{ aspectRatio: "1200 / 675" }}>
          {cardSrc && (
            // eslint-disable-next-line @next/next/no-img-element -- data URL rendered in the browser
            <img src={cardSrc} alt="" className="size-full object-cover" />
          )}
        </div>
      )}
    </DiscordMessagePreview>
  );
}
