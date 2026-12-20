"use client";

import { useHomeTracks } from "@/components/home/home-tracks-context";
import { toSeconds } from "@/components/home/previews/tracks";
import { SIRU_ASSETS } from "@/lib/brand-assets";

export const BOT_AVATAR = SIRU_ASSETS.avatar;

export interface TrackInfo {
  title: string;
  artist: string;
  duration: number;
  thumbnail: string;
}

export type SlideId =
  | "nowplaying"
  | "play"
  | "recommend"
  | "queue"
  | "ai"
  | "playlist"
  | "weather"
  | "dice"
  | "tts"
  | "checkin"
  | "welcome"
  | "goodbye"
  | "rolePanel"
  | "musicPanel";

/** A slide the bot starts on its own: a member joins or leaves, or someone presses a posted panel. */
export type SlideEvent = "join" | "leave" | "panel";

export interface SlideConfig {
  id: SlideId;
  command: string;
  args: string;
  hasTarget: boolean;
  channel: string;
  topic: string;
  hint: string;
  voice?: boolean;
  event?: SlideEvent;
  /** Typed as a plain chat message instead of a slash command. */
  plain?: boolean;
}

export const SERVER_NAME = "새벽 음감회";

const MUSIC_TOPIC = "음성 채널 재생 컨트롤러";
const CHAT_TOPIC = "일상 · 날씨 · 주사위 미니게임";
const GREETING_TOPIC = "움직이는 환영 카드 · 떠난 멤버 배웅";

/** The member who joins and leaves in the greeting slides. */
export const GREETING_MEMBER = "지우";

export const slideConfigs: SlideConfig[] = [
  { id: "nowplaying", command: "/현재곡", args: "", hasTarget: true, channel: "음악-라운지", topic: MUSIC_TOPIC, hint: "지금 재생 중인 곡 정보와 조작 버튼을 띄워요", voice: true },
  { id: "play", command: "/재생", args: "", hasTarget: false, channel: "음악-라운지", topic: MUSIC_TOPIC, hint: "제목·링크로 곡을 찾아 대기열에 추가해요", voice: true },
  { id: "recommend", command: "/음악 추천", args: "개수:4", hasTarget: false, channel: "음악-라운지", topic: MUSIC_TOPIC, hint: "현재 곡과 비슷한 추천 곡을 대기열에 추가해요", voice: true },
  { id: "queue", command: "/대기열 목록", args: "", hasTarget: true, channel: "음악-라운지", topic: MUSIC_TOPIC, hint: "대기열을 보고 곡을 골라 바로 재생하거나 빼요", voice: true },
  { id: "ai", command: "@시루", args: "비 오는 날 들을 노래 하나 틀어줘", hasTarget: false, channel: "ai-라운지", topic: "시루 AI · 대화 맥락과 도구 실행", hint: "자연어로 질문하고 필요한 도구를 바로 실행해요" },
  { id: "playlist", command: "/플레이리스트 재생", args: "이름:내 노래모음", hasTarget: false, channel: "음악-라운지", topic: MUSIC_TOPIC, hint: "저장한 플레이리스트를 한 번에 불러와요", voice: true },
  { id: "weather", command: "/날씨 지금", args: "위치:서울", hasTarget: false, channel: "수다방", topic: CHAT_TOPIC, hint: "원하는 지역의 현재 날씨와 습도를 확인해요" },
  { id: "dice", command: "/주사위", args: "개수:2", hasTarget: false, channel: "수다방", topic: CHAT_TOPIC, hint: "원하는 개수와 면으로 주사위를 굴려요" },
  { id: "tts", command: "/tts 말하기", args: "내용:5분 뒤에 시작할게요", hasTarget: false, channel: "음악-라운지", topic: MUSIC_TOPIC, hint: "음성 채널에 문장을 읽어줘요", voice: true },
  { id: "checkin", command: "/출석", args: "", hasTarget: false, channel: "수다방", topic: CHAT_TOPIC, hint: "매일 출석하면 스트릭이 쌓여요" },
  { id: "welcome", command: "", args: "", hasTarget: false, channel: "입장-인사", topic: GREETING_TOPIC, hint: "", event: "join" },
  { id: "goodbye", command: "", args: "", hasTarget: false, channel: "입장-인사", topic: GREETING_TOPIC, hint: "", event: "leave" },
  { id: "rolePanel", command: "", args: "", hasTarget: true, channel: "역할-받기", topic: "버튼을 눌러 원하는 역할을 받아요", hint: "", event: "panel" },
  { id: "musicPanel", command: "", args: "", hasTarget: false, channel: "음악-신청", topic: "곡 제목만 치면 재생 · 고정 패널", hint: "", plain: true },
];

const slideIndex = (id: SlideId) => slideConfigs.findIndex((slide) => slide.id === id);

export const QUICK_COMMANDS: ReadonlyArray<{ label: string; slide: number }> = [
  { label: "재생", slide: slideIndex("play") },
  { label: "추천", slide: slideIndex("recommend") },
  { label: "대기열", slide: slideIndex("queue") },
  { label: "TTS", slide: slideIndex("tts") },
  { label: "AI", slide: slideIndex("ai") },
  { label: "날씨", slide: slideIndex("weather") },
  { label: "출석", slide: slideIndex("checkin") },
  { label: "주사위", slide: slideIndex("dice") },
  { label: "환영", slide: slideIndex("welcome") },
  { label: "작별", slide: slideIndex("goodbye") },
  { label: "역할", slide: slideIndex("rolePanel") },
  { label: "음악 패널", slide: slideIndex("musicPanel") },
];

/** Slides the hero plays on its own, in order. */
export const AUTOPLAY_SLIDES: readonly number[] = (["play", "nowplaying", "recommend", "queue", "musicPanel", "welcome", "rolePanel"] as const).map(slideIndex);

export const MEMBER_GROUPS: ReadonlyArray<{
  name: string;
  members: ReadonlyArray<{ name: string; status: "online" | "idle" | "dnd" | "offline"; role?: string }>;
}> = [
  {
    name: "운영진",
    members: [
      { name: "서누", status: "online", role: "관리자" },
      { name: "하나", status: "online", role: "운영진" },
    ],
  },
  {
    name: "DJ",
    members: [{ name: "민준", status: "idle", role: "DJ" }],
  },
  {
    name: "멤버",
    members: [
      { name: "지우", status: "online" },
      { name: "수아", status: "dnd" },
      { name: "도윤", status: "online" },
      { name: "예린", status: "idle" },
      { name: "시루", status: "online", role: "봇" },
    ],
  },
];

export const MEMBER_STATUS: Record<"online" | "idle" | "dnd" | "offline", string> = {
  online: "bg-success",
  idle: "bg-warning",
  dnd: "bg-destructive",
  offline: "bg-discord-text-muted/50",
};

export interface SidebarChannel {
  name: string;
  voice?: boolean;
  slideIndex?: number;
}

export const SIDEBAR_CATEGORIES: ReadonlyArray<{ name: string; channels: readonly SidebarChannel[] }> = [
  {
    name: "안내",
    channels: [
      { name: "공지" },
      { name: "입장-인사", slideIndex: slideIndex("welcome") },
      { name: "역할-받기", slideIndex: slideIndex("rolePanel") },
    ],
  },
  {
    name: "수다",
    channels: [
      { name: "수다방", slideIndex: slideIndex("dice") },
      { name: "ai-라운지", slideIndex: slideIndex("ai") },
    ],
  },
  {
    name: "음악",
    channels: [
      { name: "음악-신청", slideIndex: slideIndex("musicPanel") },
      { name: "음악-라운지", voice: true, slideIndex: slideIndex("nowplaying") },
    ],
  },
];

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const PHASES = ["typing", "sent", "thinking", "reply"] as const;
export type Phase = (typeof PHASES)[number];

export interface AnimationTracks {
  featured: TrackInfo;
  playing: TrackInfo;
  queued: [TrackInfo, TrackInfo, TrackInfo];
  nowPlaying: readonly [TrackInfo, TrackInfo, TrackInfo];
}

// 홈 인기곡 1위가 /재생으로 찾아 추가하는 곡이에요. 나머지는 역할만 나눠 맡아요.
export function useAnimationTracks(): AnimationTracks {
  const [featured, second, third, fourth, fifth] = useHomeTracks().map(
    (track): TrackInfo => ({
      title: track.title,
      artist: track.artist,
      duration: toSeconds(track.duration),
      thumbnail: track.thumbnail,
    }),
  );
  return { featured, playing: second, queued: [third, fourth, fifth], nowPlaying: [fourth, third, featured] };
}

export interface ShowcasePlayerSync {
  trackIdx: number;
  isPlaying: boolean;
  progressPct: number;
  liked: boolean;
  onSelectTrack: (index: number) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLike: () => void;
  onSeekPct?: (pct: number) => void;
}
