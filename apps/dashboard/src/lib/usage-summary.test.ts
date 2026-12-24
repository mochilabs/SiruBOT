import { describe, expect, it } from "vitest";

import {
  summarizeActivation,
  summarizeIntentActivation,
  summarizeIntentDistribution,
  summarizeModules,
  summarizePlayback,
} from "./usage-summary";

const at = (h: number) => new Date(Date.UTC(2026, 10, 1, h));

describe("summarizeActivation", () => {
  it("24시간 안에 처음 쓴 서버 비율을 계산해요", () => {
    const summary = summarizeActivation([
      { joinedAt: at(0), firstUseAt: at(1), leftAt: null },
      { joinedAt: at(0), firstUseAt: at(30), leftAt: null },
      { joinedAt: at(0), firstUseAt: null, leftAt: at(2) },
      { joinedAt: at(0), firstUseAt: at(24), leftAt: null },
    ]);
    expect(summary).toEqual({ joined: 4, activated: 2, stillIn: 3, rate: 0.5 });
  });

  it("들어온 서버가 없으면 비율은 null이에요", () => {
    expect(summarizeActivation([]).rate).toBeNull();
  });
});

describe("summarizeModules", () => {
  it("익명 사용 횟수를 모듈별로 합치고 재생·온보딩 이벤트는 빼요", () => {
    const modules = summarizeModules([
      { feature: "cmd:play", count: 3 },
      { feature: "ns:controller", count: 2 },
      { feature: "msg:music-channel", count: 1 },
      { feature: "msg:ai-mention", count: 5 },
      { feature: "playback:track_error", count: 9 },
      { feature: "onboarding:sent", count: 1 },
      { feature: "cmd:unknown", count: 1 },
    ]);
    const byId = Object.fromEntries(modules.map((m) => [m.id, m]));
    expect(byId.music).toMatchObject({ uses: 6 });
    expect(byId.ai).toMatchObject({ uses: 5 });
    expect(byId.utility).toMatchObject({ uses: 0 });
    expect(modules.map((m) => m.id)).toEqual([
      "music",
      "community",
      "ai",
      "fun",
      "utility",
      "admin",
    ]);
  });
});

describe("summarizePlayback", () => {
  it("재생 이벤트만 유형별로 합쳐 많은 순서로 줘요", () => {
    expect(
      summarizePlayback([
        { feature: "playback:track_start", count: 10 },
        { feature: "playback:track_start", count: 5 },
        { feature: "playback:track_error", count: 2 },
        { feature: "cmd:play", count: 99 },
      ]),
    ).toEqual([
      { type: "track_start", count: 15 },
      { type: "track_error", count: 2 },
    ]);
  });
});

describe("summarizeIntentDistribution", () => {
  it("목적별 서버 수를 세고 고르지 않은 서버를 따로 세요", () => {
    const distribution = summarizeIntentDistribution([
      { intents: ["music", "ai"], firstUseAt: null },
      { intents: ["music"], firstUseAt: null },
      { intents: [], firstUseAt: null },
      { intents: ["unknown"], firstUseAt: null },
    ]);
    expect(distribution).toEqual([
      { id: "music", label: "음악 듣기", count: 2 },
      { id: "community", label: "커뮤니티 운영", count: 0 },
      { id: "ai", label: "AI 채팅과 TTS", count: 1 },
      { id: "alerts", label: "방송과 영상 알림", count: 0 },
      { id: "none", label: "고르지 않음", count: 2 },
    ]);
  });
});

describe("summarizeIntentActivation", () => {
  it("목적을 고른 서버 중 첫 사용 비율을 목적별로 계산해요", () => {
    const activation = summarizeIntentActivation([
      { intents: ["music"], firstUseAt: at(1) },
      { intents: ["music", "community"], firstUseAt: null },
      { intents: ["community"], firstUseAt: at(2) },
      { intents: [], firstUseAt: at(3) },
    ]);
    expect(activation).toEqual([
      { id: "music", label: "음악 듣기", guilds: 2, firstUsed: 1, rate: 0.5 },
      {
        id: "community",
        label: "커뮤니티 운영",
        guilds: 2,
        firstUsed: 1,
        rate: 0.5,
      },
      { id: "ai", label: "AI 채팅과 TTS", guilds: 0, firstUsed: 0, rate: null },
      {
        id: "alerts",
        label: "방송과 영상 알림",
        guilds: 0,
        firstUsed: 0,
        rate: null,
      },
    ]);
  });
});
