"use client";

import { type ReactNode, useEffect, useState } from "react";
import { m, useReducedMotion } from "framer-motion";

import { motionFast } from "@/components/motion/durations";

import { EASE_OUT, GREETING_MEMBER, type ShowcasePlayerSync, type SlideConfig, useAnimationTracks } from "./data";
import {
  ButtonRow,
  Container,
  DiscordButton,
  type DiscordButtonTone,
  Emoji,
  EmojiProgressBar,
  EphemeralNote,
  formatClock,
  formatKoreanDuration,
  Gallery,
  H3,
  InlineCode,
  Line,
  MdLink,
  ReplyBar,
  RoleMention,
  Section,
  SelectMenu,
  Spacer,
  Subtext,
  UserMention,
  VoiceMention,
} from "./discord-primitives";

// Each result mirrors the bot's own view for that command (apps/bot/src/**/views), so the demo
// shows what a server actually gets. Keep them in step when a bot view changes.

const REQUESTER = "사용자";
const NODE_ID = "node-1";
const VOLUME = 100;
const PLAYING_ELAPSED = 43;

/** `trackAdded` in features/music/discord/views/play.ts */
function PlayResult() {
  const { featured, playing, queued } = useAnimationTracks();
  const position = queued.length + 1;
  const waitSeconds = Math.max(0, playing.duration - PLAYING_ELAPSED) + queued.reduce((sum, track) => sum + track.duration, 0);
  return (
    <Container>
      <Section thumbnail={featured.thumbnail}>
        <Line>
          <Emoji name="music_note" /> 노래를 대기열에 추가했어요.
        </Line>
        <H3>
          <MdLink>
            {featured.title} [{formatClock(featured.duration)}]
          </MdLink>
        </H3>
        <Subtext>
          <Emoji name="artist" /> {featured.artist} · <Emoji name="user" /> <UserMention>{REQUESTER}</UserMention>
        </Subtext>
        <Subtext>
          <Emoji name="hourglass" /> 대기열 {position}번째 · 약 {formatKoreanDuration(waitSeconds)} 뒤 재생
        </Subtext>
      </Section>
    </Container>
  );
}

type RepeatMode = "off" | "queue" | "track";
const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "queue", queue: "track", track: "off" };
const REPEAT_EMOJI = { off: "repeat_off", queue: "repeat", track: "repeat_one" } as const;
const REPEAT_LABEL: Record<RepeatMode, string> = { off: "반복 꺼짐", queue: "전체 반복", track: "한 곡 반복" };

/** `controllerView` in features/music/discord/views/controller.ts (text controller, outside the pinned panel) */
function NowPlayingResult({
  clicked,
  playing,
  playerSync,
  onInteract,
}: {
  clicked: boolean;
  playing: boolean;
  playerSync?: ShowcasePlayerSync;
  onInteract?: () => void;
}) {
  const shouldReduce = useReducedMotion();
  const { nowPlaying } = useAnimationTracks();
  const [localTrackIdx, setLocalTrackIdx] = useState(0);
  const [localPlaying, setLocalPlaying] = useState(true);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [localElapsed, setLocalElapsed] = useState(0);

  useEffect(() => {
    if (playerSync) return;
    setLocalTrackIdx(clicked ? 1 : 0);
    setLocalElapsed(0);
  }, [clicked, playerSync]);

  const count = nowPlaying.length;
  const trackIdx = playerSync ? Math.min(Math.max(playerSync.trackIdx, 0), count - 1) : localTrackIdx;
  const userPlaying = playerSync ? playerSync.isPlaying : localPlaying;
  const isPlaying = playing && userPlaying;

  useEffect(() => {
    if (playerSync || !isPlaying || shouldReduce) return undefined;
    const timer = setInterval(() => setLocalElapsed((prev) => (prev + 1) % 30), 1000);
    return () => clearInterval(timer);
  }, [playerSync, isPlaying, shouldReduce]);

  const track = nowPlaying[trackIdx];
  const position = playerSync
    ? Math.round((Math.min(100, Math.max(0, playerSync.progressPct)) / 100) * track.duration)
    : Math.min(track.duration, (trackIdx === 0 ? PLAYING_ELAPSED : 4) + localElapsed);
  // The demo queue loops so the controller always has a next track to skip to.
  const upcoming = Array.from({ length: count - 1 }, (_, offset) => nowPlaying[(trackIdx + offset + 1) % count]!);
  const queueLeft = track.duration - position + upcoming.reduce((sum, next) => sum + next.duration, 0);

  const selectTrack = (index: number) => {
    if (playerSync) playerSync.onSelectTrack(index);
    else {
      setLocalTrackIdx(index);
      setLocalElapsed(0);
      setLocalPlaying(true);
    }
    onInteract?.();
  };

  return (
    <Container>
      <Section thumbnail={track.thumbnail}>
        <m.div
          key={track.title}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionFast }}
          className="space-y-0.5"
        >
          <Subtext>
            <VoiceMention>음악-라운지</VoiceMention> 에서 {userPlaying ? "재생 중" : "일시정지됨"}
          </Subtext>
          <H3>
            <MdLink>{track.title}</MdLink>
          </H3>
          <Subtext>
            <Emoji name="artist_l" /> {track.artist}
          </Subtext>
          <Subtext>
            <EmojiProgressBar ratio={position / track.duration} />{" "}
            <span data-discord-elapsed className="tabular-nums">
              ({formatClock(position)} / {formatClock(track.duration)})
            </span>
          </Subtext>
        </m.div>
      </Section>
      <ButtonRow>
        <DiscordButton label="Discord 이전 곡" onClick={() => selectTrack((trackIdx + count - 1) % count)}>
          <Emoji name="arrow_back" />
        </DiscordButton>
        <DiscordButton
          label={userPlaying ? "Discord 일시정지" : "Discord 재생"}
          onClick={() => {
            if (playerSync) playerSync.onTogglePlay();
            else setLocalPlaying((p) => !p);
            onInteract?.();
          }}
        >
          <Emoji name={userPlaying ? "pause" : "play"} />
        </DiscordButton>
        <DiscordButton
          target
          pressed={clicked}
          label="Discord 다음 곡"
          onClick={() => selectTrack((trackIdx + 1) % count)}
        >
          <Emoji name="arrow_forward" />
        </DiscordButton>
        <DiscordButton
          label="Discord 정지"
          onClick={() => {
            if (playerSync) playerSync.onStop();
            else {
              setLocalPlaying(false);
              setLocalElapsed(0);
            }
            onInteract?.();
          }}
        >
          <Emoji name="stop" />
        </DiscordButton>
        <DiscordButton
          label={`Discord ${REPEAT_LABEL[repeat]}`}
          onClick={() => {
            setRepeat((mode) => NEXT_REPEAT[mode]);
            onInteract?.();
          }}
        >
          <Emoji name={REPEAT_EMOJI[repeat]} />
        </DiscordButton>
      </ButtonRow>
      {upcoming.length > 0 ? (
        <>
          <Subtext>
            <Emoji name="scroll" /> 대기열 {upcoming.length}곡 ({formatKoreanDuration(queueLeft)} 남음)
          </Subtext>
          <Spacer />
          <div>
            {upcoming.map((next, index) => (
              <Subtext key={next.title}>
                {index + 1}. {next.title}
              </Subtext>
            ))}
          </div>
          <Spacer />
        </>
      ) : null}
      <Subtext>
        <Emoji name="radio_wave" /> {NODE_ID} <Emoji name="volume_up" /> {VOLUME}% <Emoji name="user" /> <UserMention>{REQUESTER}</UserMention>
      </Subtext>
    </Container>
  );
}

/** `recommendAdded` in features/music/discord/views/related.ts */
function RecommendResult() {
  const { playing, queued } = useAnimationTracks();
  const picks = [...queued, playing];
  return (
    <Container>
      <div>
        <Line>
          <Emoji name="sparkle" /> 추천 곡 <strong>{picks.length}곡</strong>을 대기열에 추가했어요.
        </Line>
        <ol className="list-decimal pl-5 text-sm leading-snug text-discord-text marker:text-discord-text-muted">
          {picks.map((track) => (
            <li key={track.title}>
              <strong>{track.title}</strong>
            </li>
          ))}
        </ol>
      </div>
    </Container>
  );
}

/** The notice `/플레이리스트 재생` edits in (features/music/application/playlistPlayback.ts) */
function PlaylistResult() {
  return (
    <Container>
      <Line>
        <strong>12곡 중 12곡</strong>을 대기열에 추가했어요.
      </Line>
    </Container>
  );
}

/** `queueList` in features/music/discord/views/queue.ts */
function QueueResult({ clicked, onInteract }: { clicked: boolean; onInteract?: () => void }) {
  const { featured, queued } = useAnimationTracks();
  const tracks = [...queued, featured];
  const total = tracks.reduce((sum, track) => sum + track.duration, 0);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    setSelected(clicked ? 1 : null);
  }, [clicked]);

  const picked = selected === null ? null : tracks[selected];

  return (
    <Container>
      <div>
        <H3>
          <Emoji name="scroll" /> 대기열 목록
        </H3>
        {tracks.map((track, index) => (
          <Line key={track.title}>
            <InlineCode>#{index + 1}</InlineCode>{" "}
            <MdLink>
              {track.title} [{formatClock(track.duration)}]
            </MdLink>
          </Line>
        ))}
        <Line />
        <Subtext>
          페이지 1/1 | 총 {tracks.length}곡 | {formatKoreanDuration(total)} 남음
        </Subtext>
      </div>
      <SelectMenu
        placeholder="곡을 선택하세요"
        target
        pressed={clicked}
        onClick={() => {
          setSelected((current) => (current === null ? 0 : (current + 1) % tracks.length));
          onInteract?.();
        }}
      >
        {picked ? `#${(selected ?? 0) + 1} ${picked.title}` : undefined}
      </SelectMenu>
      <ButtonRow>
        <DiscordButton label="선택한 곡부터 재생" disabled={!picked} onClick={onInteract} className="px-3">
          <Emoji name="arrow_forward" /> 선택한 곡부터 재생
        </DiscordButton>
        <DiscordButton label="선택한 곡 제거" tone="danger" disabled={!picked} onClick={onInteract} className="px-3">
          <Emoji name="trash" /> 선택한 곡 제거
        </DiscordButton>
      </ButtonRow>
    </Container>
  );
}

/** `finalPayloads` in features/ai-chat/discord/views/chatView.ts: a bare text display, no container. */
function ChatResult() {
  const { featured } = useAnimationTracks();
  return (
    <Line>
      비 오는 날 듣기 좋은 <strong>{featured.title}</strong>({featured.artist})를 대기열에 추가했어요. 잔잔한 곡이라 빗소리와 잘 어울려요.
    </Line>
  );
}

/** `weatherImageView` in discord/views/weather.ts: the rendered card alone. */
function WeatherResult() {
  return (
    <Container>
      <Gallery src="/images/demo-weather.png" alt="서울 현재 날씨 18도, 맑음, 체감 17도, 습도 45%" width={960} height={320} />
    </Container>
  );
}

/** features/games/discord/commands/dice.ts */
function DiceResult() {
  const rolls = [3, 5];
  return (
    <Container>
      <div>
        <H3>
          <Emoji name="dice" /> 주사위 굴림
        </H3>
        <Line>
          <strong>2d6</strong> → <InlineCode>{rolls.join(" + ")}</InlineCode> = <strong>{rolls[0]! + rolls[1]!}</strong>
        </Line>
        <Subtext>{REQUESTER} 님이 굴렸어요.</Subtext>
      </div>
    </Container>
  );
}

/** `handleTtsSpeak` in features/tts/discord/ttsCommandHandlers.ts: an ephemeral notice. */
function TtsResult() {
  return (
    <div className="space-y-1.5">
      <Container>
        <Line>
          <Emoji name="volume_up" /> 재생 중인 곡 위에 문장을 읽어요.
        </Line>
      </Container>
      <EphemeralNote />
    </div>
  );
}

/** features/games/discord/commands/checkin.ts */
function CheckinResult() {
  return (
    <Container>
      <div>
        <H3>
          <Emoji name="success" /> 출석 완료!
        </H3>
        <Line />
        <Line>
          <strong>{REQUESTER}</strong> 님, <Emoji name="fire" /> <strong>12일 연속</strong> 출석 중이에요!
        </Line>
      </div>
    </Container>
  );
}

/**
 * `greetingComponents` in features/greeting/discord/views/greeting.ts with the default templates and
 * cards (`DEFAULT_GREETINGS` in packages/utils). The card images are rendered by data-api's greeting renderer.
 */
function GreetingResult({ kind }: { kind: "welcome" | "goodbye" }) {
  return (
    <Container>
      {kind === "welcome" ? (
        <Line>
          <UserMention>{GREETING_MEMBER}</UserMention>님이 입장했어요. 반가워요!
        </Line>
      ) : (
        <Line>{GREETING_MEMBER}님이 서버를 떠났어요.</Line>
      )}
      <Gallery
        src={kind === "welcome" ? "/images/demo-welcome.png" : "/images/demo-goodbye.png"}
        alt={kind === "welcome" ? `${GREETING_MEMBER} 님 반가워요! 시루 라운지의 128번째 멤버` : `잘 가요, ${GREETING_MEMBER}. 다음에 또 만나요`}
        width={800}
        height={450}
      />
    </Container>
  );
}

const PANEL_TITLE = "관심사 역할을 골라요";
const PANEL_ACCENT = "#5fb3a1";
const PANEL_ROLES: ReadonlyArray<{ label: string; emoji: string; tone: DiscordButtonTone; color: string }> = [
  { label: "게이머", emoji: "🎮", tone: "primary", color: "#5fb3a1" },
  { label: "음악 감상", emoji: "🎧", tone: "success", color: "#f0b232" },
  { label: "스터디", emoji: "📚", tone: "secondary", color: "#8a7bff" },
  { label: "공지 알림", emoji: "🔔", tone: "danger", color: "#ee6f8b" },
];
const PANEL_TARGET = PANEL_ROLES[0]!.label;

/**
 * `rolePanelView` in features/role-panels/discord/views/rolePanel.ts (button mode, no image), and the
 * ephemeral reply from features/role-panels/discord/interaction-handlers/rolePanelButton.ts.
 */
function RolePanelResult({ clicked, onInteract }: { clicked: boolean; onInteract?: () => void }) {
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const [reply, setReply] = useState<{ label: string; granted: boolean } | null>(null);

  useEffect(() => {
    setHeld(new Set(clicked ? [PANEL_TARGET] : []));
    setReply(clicked ? { label: PANEL_TARGET, granted: true } : null);
  }, [clicked]);

  const toggle = (label: string) => {
    const granted = !held.has(label);
    const next = new Set(held);
    if (granted) next.add(label);
    else next.delete(label);
    setHeld(next);
    setReply({ label, granted });
    onInteract?.();
  };

  const replyRole = reply ? PANEL_ROLES.find((role) => role.label === reply.label) : undefined;

  return (
    <div className="space-y-2">
      <Container accent={PANEL_ACCENT}>
        <H3>🎫 {PANEL_TITLE}</H3>
        <Spacer />
        <Line>버튼을 누르면 역할을 받고, 한 번 더 누르면 해제돼요.</Line>
        <Spacer />
        <ButtonRow>
          {PANEL_ROLES.map((role) => (
            <DiscordButton
              key={role.label}
              tone={role.tone}
              target={role.label === PANEL_TARGET}
              pressed={clicked && role.label === PANEL_TARGET}
              label={`${role.label} 역할 ${held.has(role.label) ? "해제" : "받기"}`}
              onClick={() => toggle(role.label)}
              className="px-3"
            >
              <span aria-hidden>{role.emoji}</span>
              {role.label}
            </DiscordButton>
          ))}
        </ButtonRow>
      </Container>
      {reply && replyRole ? (
        <m.div
          key={`${reply.label}-${reply.granted}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: motionFast, ease: EASE_OUT }}
          className="space-y-1.5"
        >
          <ReplyBar author="시루">{PANEL_TITLE}</ReplyBar>
          <Container>
            <Line>
              <Emoji name="success" /> <RoleMention color={replyRole.color}>{reply.label}</RoleMention> 역할을{" "}
              {reply.granted ? "받았어요." : "해제했어요."}
            </Line>
          </Container>
          <EphemeralNote />
        </m.div>
      ) : null}
    </div>
  );
}

export function commandResult(
  slide: SlideConfig,
  clicked: boolean,
  playing: boolean,
  playerSync?: ShowcasePlayerSync,
  onInteract?: () => void,
): ReactNode {
  switch (slide.id) {
    case "nowplaying":
      return <NowPlayingResult clicked={clicked} playing={playing} playerSync={playerSync} onInteract={onInteract} />;
    case "play":
      return <PlayResult />;
    case "recommend":
      return <RecommendResult />;
    case "playlist":
      return <PlaylistResult />;
    case "queue":
      return <QueueResult clicked={clicked} onInteract={onInteract} />;
    case "ai":
      return <ChatResult />;
    case "weather":
      return <WeatherResult />;
    case "dice":
      return <DiceResult />;
    case "tts":
      return <TtsResult />;
    case "checkin":
      return <CheckinResult />;
    case "welcome":
      return <GreetingResult kind="welcome" />;
    case "goodbye":
      return <GreetingResult kind="goodbye" />;
    case "rolePanel":
      return <RolePanelResult clicked={clicked} onInteract={onInteract} />;
  }
}
