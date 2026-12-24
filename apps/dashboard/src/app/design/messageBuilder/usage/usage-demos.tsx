"use client";

import { type ReactNode, useState } from "react";
import Image from "next/image";
import { TICKET_CONFIG_DEFAULTS } from "@sirubot/utils/ticket";

import { type AccentOption, MessageBuilder, type MessageStyle } from "@/components/discord/message-builder";
import { Field } from "@/components/primitives/field";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Scope = "전부" | "강조색과 미리보기" | "미리보기만";

function UsageSection({
  id,
  title,
  where,
  scope,
  now,
  gain,
  backend,
  children,
}: {
  id: string;
  title: string;
  where: string;
  scope: Scope;
  now: string;
  gain: string;
  backend?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-5 border-t border-border-subtle pt-8 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-foreground">{title}</h2>
          <Badge size="sm" variant={scope === "전부" ? "primary" : "secondary"}>
            {scope}
          </Badge>
          {backend && (
            <Badge size="sm" variant="warning">
              저장 필드 추가 필요
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{where}</p>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[4rem_1fr]">
          <dt className="text-muted-foreground">지금</dt>
          <dd className="text-foreground">{now}</dd>
          <dt className="text-muted-foreground">바뀌는 점</dt>
          <dd className="text-foreground">{gain}</dd>
          {backend && (
            <>
              <dt className="text-muted-foreground">필요한 일</dt>
              <dd className="text-foreground">{backend}</dd>
            </>
          )}
        </dl>
      </div>
      {children}
    </section>
  );
}

function TextField({ label, value, onChange, rows }: { label: string; value: string; onChange: (value: string) => void; rows?: number }) {
  return (
    <Field label={label}>
      {({ id }) =>
        rows ? (
          <Textarea id={id} rows={rows} value={value} onChange={(event) => onChange(event.target.value)} />
        ) : (
          <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} />
        )
      }
    </Field>
  );
}

const Title = ({ children }: { children: string }) =>
  children.trim() ? <p className="text-base font-bold text-discord-text">{children}</p> : null;
const Body = ({ children }: { children: string }) =>
  children.trim() ? <p className="whitespace-pre-wrap text-sm text-discord-text">{children}</p> : null;
const DiscordButton = ({ children }: { children: string }) => (
  <span className="inline-flex h-8 w-fit items-center rounded-control bg-discord-btn-active px-3 text-sm font-medium text-discord-text">{children}</span>
);

function GreetingDemo() {
  const [style, setStyle] = useState<MessageStyle>({ layout: "container", accentColor: null });
  const [template, setTemplate] = useState("{유저}님, 밤의 음성 채널에 오신 걸 환영해요.\n규칙은 #공지에서 확인해 주세요.");
  return (
    <MessageBuilder
      style={style}
      onStyleChange={setStyle}
      fields={<TextField label="메시지 템플릿" rows={3} value={template} onChange={setTemplate} />}
      preview={
        <>
          <Body>{template.replaceAll("{유저}", "새벽감성")}</Body>
          <Image src="/images/banner_without_text.png" alt="" width={720} height={240} className="max-h-36 w-full rounded-control object-cover" />
        </>
      }
    />
  );
}

function RolePanelDemo() {
  const [style, setStyle] = useState<MessageStyle>({ layout: "container", accentColor: "#ff85c1" });
  const [title, setTitle] = useState("알림 역할");
  const [body, setBody] = useState("받고 싶은 알림을 눌러 주세요. 다시 누르면 해제돼요.");
  return (
    <MessageBuilder
      style={style}
      onStyleChange={setStyle}
      allowLayout={false}
      fields={
        <>
          <TextField label="제목" value={title} onChange={setTitle} />
          <TextField label="안내 문구" rows={2} value={body} onChange={setBody} />
        </>
      }
      preview={
        <>
          <Title>{title}</Title>
          <Body>{body}</Body>
          <div className="flex flex-wrap gap-1.5">
            <DiscordButton>신곡 알림</DiscordButton>
            <DiscordButton>방송 알림</DiscordButton>
            <DiscordButton>이벤트</DiscordButton>
          </div>
        </>
      }
    />
  );
}

const CUSTOM_COMMAND_ACCENTS: readonly AccentOption[] = [
  { value: "#5865f2", label: "파랑" },
  { value: "#57f287", label: "초록" },
  { value: "#ed4245", label: "빨강" },
  { value: "#9b59b6", label: "보라" },
  { value: "#95a5a6", label: "회색" },
];

function CustomCommandDemo() {
  const [style, setStyle] = useState<MessageStyle>({ layout: "container", accentColor: "#5865f2" });
  const [heading, setHeading] = useState("오늘의 안내");
  const [body, setBody] = useState("23시부터 노래방 이벤트가 있어요. 신청은 #노래방 채널에서 받아요.");
  return (
    <MessageBuilder
      style={style}
      onStyleChange={setStyle}
      allowLayout={false}
      allowDefaultAccent={false}
      accentOptions={CUSTOM_COMMAND_ACCENTS}
      fields={
        <>
          <TextField label="제목 줄" value={heading} onChange={setHeading} />
          <TextField label="텍스트" rows={2} value={body} onChange={setBody} />
        </>
      }
      preview={
        <>
          <Title>{heading}</Title>
          <div className="h-px bg-discord-btn-active" />
          <Body>{body}</Body>
        </>
      }
    />
  );
}

function TicketPanelDemo() {
  const [style, setStyle] = useState<MessageStyle>({ layout: "container", accentColor: null });
  const [title, setTitle] = useState(TICKET_CONFIG_DEFAULTS.panelTitle);
  const [body, setBody] = useState(TICKET_CONFIG_DEFAULTS.panelDescription);
  return (
    <MessageBuilder
      style={style}
      onStyleChange={setStyle}
      allowLayout={false}
      fields={
        <>
          <TextField label="패널 제목" value={title} onChange={setTitle} />
          <TextField label="패널 안내 문구" rows={2} value={body} onChange={setBody} />
        </>
      }
      preview={
        <>
          <Title>{title}</Title>
          <Body>{body}</Body>
          <DiscordButton>티켓 열기</DiscordButton>
        </>
      }
    />
  );
}

function ScheduledMessageDemo() {
  const [style, setStyle] = useState<MessageStyle>({ layout: "components", accentColor: null });
  const [content, setContent] = useState("오늘 밤 10시, 정기 음악 감상회가 열려요. 음성 채널 '라운지'로 와 주세요.");
  return (
    <MessageBuilder
      style={style}
      onStyleChange={setStyle}
      showStyle={false}
      fields={<TextField label="메시지" rows={3} value={content} onChange={setContent} />}
      preview={<Body>{content}</Body>}
    />
  );
}

function SocialAlertDemo() {
  const [style, setStyle] = useState<MessageStyle>({ layout: "components", accentColor: null });
  const [name, setName] = useState("방송 알림");
  const [template, setTemplate] = useState("{author}님이 방송을 시작했어요\n{title}\n{url}");
  return (
    <MessageBuilder
      style={style}
      onStyleChange={setStyle}
      showStyle={false}
      author={{ name: name.trim() || "웹훅" }}
      fields={
        <>
          <TextField label="웹훅 이름" value={name} onChange={setName} />
          <TextField label="알림 메시지" rows={3} value={template} onChange={setTemplate} />
        </>
      }
      preview={
        <Body>
          {template
            .replaceAll("{author}", "새벽라디오")
            .replaceAll("{title}", "잔잔한 밤 노래 같이 들어요")
            .replaceAll("{url}", "https://youtu.be/…")}
        </Body>
      }
    />
  );
}


export function UsageDemos() {
  return (
    <div className="flex flex-col gap-8">
      <UsageSection
        id="greeting"
        title="입장, 작별, 생일 인사"
        where="서버 설정 > 환영·작별·생일 축하 > 채널과 레이아웃"
        scope="전부"
        now="레이아웃 드롭다운, 강조색, 봇 기본색 버튼이 설명 문장과 따로 놓여 있고, 문구 미리보기는 없어요."
        gain="세 종류가 같은 빌더를 쓰고, 템플릿을 고치면 옆에서 바로 보여요."
      >
        <GreetingDemo />
      </UsageSection>
      <UsageSection
        id="role-panel"
        title="역할 패널"
        where="서버 설정 > 역할 패널 > 패널 편집"
        scope="강조색과 미리보기"
        now="강조색이 이미지 필드 안에 있고, 미리보기는 폼 맨 아래에 있어요."
        gain="항상 컨테이너라 레이아웃은 숨기고, 미리보기가 입력 옆에 붙어요."
      >
        <RolePanelDemo />
      </UsageSection>
      <UsageSection
        id="custom-command"
        title="커스텀 명령어 메시지"
        where="커스텀 명령어 > 메시지 전송 단계 > 디자인"
        scope="강조색과 미리보기"
        now="색 이름 5개를 동그라미로 고르고, 미리보기 상자에 근사치라고 적혀 있어요."
        gain="저장 형식은 그대로 두고 이름 붙은 색 칩으로 고르며, 미리보기는 다른 곳과 같은 Discord 모양이 돼요."
      >
        <CustomCommandDemo />
      </UsageSection>
      <UsageSection
        id="ticket"
        title="티켓 패널"
        where="서버 설정 > 티켓 > 패널 문구"
        scope="강조색과 미리보기"
        now="제목과 안내 문구 입력만 있고, 게시하기 전엔 모양을 볼 수 없어요."
        gain="게시 전에 패널 모양을 확인해요."
        backend="강조색을 쓰려면 티켓 설정에 색 필드를 더하고 봇 뷰에 반영해야 해요. 미리보기만은 바로 쓸 수 있어요."
      >
        <TicketPanelDemo />
      </UsageSection>
      <UsageSection
        id="scheduled"
        title="예약 메시지"
        where="서버 설정 > 예약 메시지 > 새 예약"
        scope="미리보기만"
        now="일반 텍스트로 보내고 미리보기가 없어요."
        gain="스타일 선택은 숨기고, 보내질 모습만 옆에 보여줘요."
      >
        <ScheduledMessageDemo />
      </UsageSection>
      <UsageSection
        id="social"
        title="소셜 알림"
        where="서버 설정 > 소셜 알림 > 구독 추가"
        scope="미리보기만"
        now="웹훅 이름과 알림 템플릿을 따로 고치고, 합쳐진 모습은 볼 수 없어요."
        gain="웹훅 이름이 보낸 사람 자리에 들어가고, 변수가 예시 값으로 채워져 보여요."
      >
        <SocialAlertDemo />
      </UsageSection>
    </div>
  );
}
