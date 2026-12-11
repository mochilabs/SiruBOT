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

export interface SlideConfig {
  command: string;
  args: string;
  hasTarget: boolean;
  channel: string;
  topic: string;
  hint: string;
  voice?: boolean;
}

export const slideConfigs: SlideConfig[] = [
  {
    command: "/현재곡",
    args: "",
    hasTarget: true,
    channel: "음악-라운지",
    topic: "음성 채널 재생 컨트롤러",
    hint: "지금 재생 중인 곡 정보와 조작 버튼을 띄워요",
    voice: true,
  },
  {
    command: "/재생",
    args: "",
    hasTarget: true,
    channel: "음악-라운지",
    topic: "음성 채널 재생 컨트롤러",
    hint: "제목·링크로 곡을 찾아 대기열에 추가해요",
    voice: true,
  },
  {
    command: "/음악 추천",
    args: "",
    hasTarget: false,
    channel: "음악-라운지",
    topic: "음성 채널 재생 컨트롤러",
    hint: "현재 곡 분위기에 맞는 추천곡을 추가해요",
    voice: true,
  },
  {
    command: "/대기열 목록",
    args: "",
    hasTarget: true,
    channel: "음악-라운지",
    topic: "음성 채널 재생 컨트롤러",
    hint: "대기열 목록을 보고 페이지를 넘겨요",
    voice: true,
  },
  {
    command: "@시루",
    args: "비 오는 날 들을 노래 하나 틀어줘",
    hasTarget: false,
    channel: "ai-라운지",
    topic: "시루 AI · 대화 맥락과 도구 실행",
    hint: "자연어로 질문하고 필요한 도구를 바로 실행해요",
  },
  {
    command: "/플레이리스트 재생",
    args: "내 노래모음",
    hasTarget: false,
    channel: "음악-라운지",
    topic: "음성 채널 재생 컨트롤러",
    hint: "저장한 플레이리스트를 한 번에 불러와요",
    voice: true,
  },
  {
    command: "/날씨 지금",
    args: "위치:서울",
    hasTarget: false,
    channel: "수다방",
    topic: "일상 · 날씨 · 주사위 미니게임",
    hint: "원하는 지역의 현재 날씨와 습도를 확인해요",
  },
  {
    command: "/주사위",
    args: "개수:2",
    hasTarget: true,
    channel: "수다방",
    topic: "일상 · 날씨 · 주사위 미니게임",
    hint: "원하는 개수와 면으로 주사위를 굴려요",
  },
  {
    command: "/tts 말하기",
    args: "5분 뒤에 시작할게요",
    hasTarget: false,
    channel: "음악-라운지",
    topic: "음성 채널 재생 컨트롤러",
    hint: "음성 채널에 문장을 읽어줘요",
    voice: true,
  },
  {
    command: "/출석",
    args: "",
    hasTarget: false,
    channel: "수다방",
    topic: "일상 · 날씨 · 주사위 미니게임",
    hint: "매일 출석하면 스트릭이 쌓여요",
  },
];

export const QUICK_COMMANDS: ReadonlyArray<{ label: string; slide: number }> = [
  { label: "재생", slide: 1 },
  { label: "추천", slide: 2 },
  { label: "대기열", slide: 3 },
  { label: "TTS", slide: 8 },
  { label: "AI", slide: 4 },
  { label: "날씨", slide: 6 },
  { label: "출석", slide: 9 },
  { label: "주사위", slide: 7 },
];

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

export const SIDEBAR_CHANNELS: ReadonlyArray<{ name: string; voice?: boolean; slideIndex: number }> = [
  { name: "공지", slideIndex: 6 },
  { name: "수다방", slideIndex: 7 },
  { name: "ai-라운지", slideIndex: 4 },
  { name: "음악-라운지", voice: true, slideIndex: 0 },
];

export const FEATURED_COMMAND = "/재생";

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
