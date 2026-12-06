"use client";

import { useState } from "react";
import Image from "next/image";

import { MessageBuilder, type MessageStyle } from "@/components/discord/message-builder";
import { Field } from "@/components/primitives/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export function MessageBuilderDemo() {
  const [style, setStyle] = useState<MessageStyle>({ layout: "container", accentColor: null });
  const [title, setTitle] = useState("역할 받기");
  const [body, setBody] = useState("아래 버튼을 눌러 알림 받을 역할을 골라 주세요.");
  const [buttonLabel, setButtonLabel] = useState("신곡 알림");
  const [withImage, setWithImage] = useState(true);

  return (
    <MessageBuilder
      style={style}
      onStyleChange={setStyle}
      fields={
        <>
          <Field label="제목">
            {({ id }) => <Input id={id} value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} />}
          </Field>
          <Field label="본문">
            {({ id }) => <Textarea id={id} rows={3} value={body} onChange={(event) => setBody(event.target.value)} />}
          </Field>
          <Field label="버튼 이름">
            {({ id }) => <Input id={id} value={buttonLabel} maxLength={40} onChange={(event) => setButtonLabel(event.target.value)} />}
          </Field>
          <Switch checked={withImage} onChange={setWithImage} label="이미지 넣기" labelPosition="left" />
        </>
      }
      preview={
        <>
          {title.trim() && <p className="text-base font-bold text-discord-text">{title}</p>}
          {body.trim() && <p className="whitespace-pre-wrap text-sm text-discord-text">{body}</p>}
          {withImage && (
            <Image
              src="/images/banner_without_text.png"
              alt=""
              width={720}
              height={240}
              className="max-h-40 w-full rounded-control object-cover"
            />
          )}
          {buttonLabel.trim() && (
            <span className="inline-flex h-8 w-fit items-center rounded-control bg-discord-btn-active px-3 text-sm font-medium text-discord-text">
              {buttonLabel}
            </span>
          )}
        </>
      }
    />
  );
}
