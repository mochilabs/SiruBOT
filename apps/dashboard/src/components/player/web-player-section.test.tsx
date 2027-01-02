// @vitest-environment happy-dom
import type * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import WebPlayerSection from "./web-player-section";

vi.mock("@/components/player/player-live-tab", () => ({ default: ({ leading }: { leading?: React.ReactNode }) => <div><p>라이브</p>{leading}</div> }));
vi.mock("@/lib/swr", () => ({
  createApiFetcher: () => vi.fn(),
  useGuildResource: () => ({ data: { totalPlays: 1, top: [{ id: "t1", title: "인기 곡", artist: "가수", duration: 1000, thumbnail: null, url: "https://example.com/1", source: "youtube", totalPlays: 1, playCount: 3 }], recent: [] }, isLoading: false, mutate: vi.fn() }),
  useAuthedSWR: (key: string | null) => ({
    data: key === "/api/playlists"
      ? { playlists: [{ id: "p1", name: "내 목록", _count: { tracks: 1 } }] }
      : key === "/api/playlists/p1"
        ? { tracks: [{ id: "s1", playlistTrackId: "pt1", title: "담은 곡", artist: "가수", duration: 1000 }] }
        : undefined,
    isLoading: false,
    mutate: vi.fn(),
  }),
}));
const voice = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("./voice-context", () => ({ useVoiceContext: () => ({ data: voice.current }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));
const screen = vi.hoisted(() => ({ desktop: true }));
vi.mock("@/hooks/use-window-class", () => ({ useMinWidth: () => screen.desktop }));
vi.mock("react-intersection-observer", () => ({ useInView: () => ({ ref: vi.fn(), inView: false }) }));

let root: Root;
let element: HTMLDivElement;
beforeEach(() => {
  voice.current = undefined;
  screen.desktop = true;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  element.remove();
  vi.unstubAllGlobals();
});

describe("WebPlayerSection layout", () => {
  it("puts search and history in the supporting pane", async () => {
    await act(async () => { root.render(<WebPlayerSection guildId="guild-a" />); });
    const grid = element.querySelector("div.grid");
    expect(grid?.className).toContain("expanded:grid-cols-[minmax(0,1fr)_var(--pane-support)]");
    const support = element.querySelector('aside[aria-label="곡 검색과 재생 기록"]');
    expect(support?.textContent).toContain("곡 검색");
    expect(support?.textContent).toContain("인기 곡");
    expect(grid?.firstElementChild?.textContent).toContain("라이브");
  });

  it("leaves card padding to the padding variant", async () => {
    await act(async () => { root.render(<WebPlayerSection guildId="guild-a" />); });
    const card = element.querySelector('[data-slot="card"]') ?? element.querySelector("aside > div > div");
    expect(card?.className).not.toMatch(/(^|\s)(sm:)?p-6(\s|$)/);
  });
});

const button = (label: string) =>
  [...document.body.querySelectorAll<HTMLElement>('button, [role="tab"]')].find((node) => node.textContent?.trim() === label || node.getAttribute("aria-label") === label)!;
const click = async (label: string) => {
  await act(async () => { button(label).click(); });
};
const sheet = () => document.body.querySelector('[data-slot="sheet-content"]')!;

describe("add track sheet", () => {
  async function openSheet() {
    screen.desktop = false;
    await act(async () => { root.render(<WebPlayerSection guildId="guild-a" />); });
    await act(async () => { element.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click(); });
  }

  it("has no card and keeps playlists in the same sheet", async () => {
    await openSheet();
    await click("내 플레이리스트");
    await click("곡 선택");
    expect(document.body.querySelectorAll('[data-slot="sheet-content"]')).toHaveLength(1);
    expect(document.body.querySelector('[data-slot="dialog-content"]')).toBeNull();
    expect(sheet().querySelector('[data-slot="card"]')).toBeNull();
    expect(sheet().textContent).toContain("담은 곡");
  });

  it("turns off every play button and says why while songs cannot be added", async () => {
    voice.current = { voice: { inVoice: false, voiceChannelName: null, canControl: false, canPlay: false } };
    await openSheet();
    expect(sheet().textContent).toContain("음성 채널에 들어");
    expect((button("인기 곡 다시 재생") as HTMLButtonElement).disabled).toBe(true);
    await click("내 플레이리스트");
    expect((button("전체 재생") as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the picked songs across going back and switching tabs", async () => {
    await openSheet();
    await click("내 플레이리스트");
    await click("곡 선택");
    await click("모두 선택");
    await click("플레이리스트 목록으로");
    await click("많이 듣는 곡");
    await click("내 플레이리스트");
    await click("곡 선택");
    expect(sheet().textContent).toContain("선택한 1곡 재생");
  });

  it.each([
    [{ inVoice: false, voiceChannelName: null, botVoiceChannelName: "라운지" }, "음성 채널에 들어가면 곡을 추가할 수 있어요."],
    [{ inVoice: true, voiceChannelName: "잡담", botVoiceChannelName: "라운지" }, "시루는 라운지에 있어요. 같은 채널에 들어와 주세요."],
  ])("says why songs cannot be added", async (state, reason) => {
    voice.current = { voice: { ...state, canControl: false, canPlay: false } };
    await openSheet();
    expect(sheet().textContent).toContain(reason);
    expect(element.textContent).toContain(reason);
  });
});
