// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import type { LyricsPayload } from "@/app/api/servers/[id]/lyrics/route";

import { LyricsPanel } from "./lyrics-panel";
import { LYRICS_TRANSLATION_POLL_MS } from "./lyrics-sync";

const remote = vi.hoisted(() => ({
  data: undefined as LyricsPayload | undefined,
  mutate: vi.fn(async () => undefined),
}));

vi.mock("@/lib/swr", () => ({
  createApiFetcher: () => vi.fn(),
  useGuildResource: () => ({
    data: remote.data,
    error: undefined,
    isLoading: false,
    isValidating: false,
    mutate: remote.mutate,
  }),
}));

function payload(status: "pending" | "ready"): LyricsPayload {
  return {
    trackName: "곡",
    artistName: "가수",
    plainLyrics: "あいうえお",
    syncedLyrics: null,
    translation: { status, lines: status === "ready" ? { あいうえお: "아이우에오" } : null },
  };
}

const state = {
  guildId: "guild-1",
  playing: true,
  paused: false,
  volume: 100,
  repeatMode: "off",
  trackTitle: "곡",
  trackAuthor: "가수",
  artworkUrl: null,
  durationMs: 180_000,
  positionMs: 0,
  isStream: false,
  sourceName: null,
  requesterName: null,
  queueLength: 0,
  queue: [],
  updatedAt: 0,
  ageMs: 0,
  stale: false,
} as LivePlayerState;

let root: Root;
let host: HTMLDivElement;

async function render() {
  await act(async () => {
    root.render(<LyricsPanel state={state} receivedAt={0} guildId="guild-1" unavailable={false} />);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  remote.mutate.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("LyricsPanel translation polling", () => {
  it("refetches while the translation is pending and stops once it is ready", async () => {
    remote.data = payload("pending");
    await render();

    await act(async () => {
      vi.advanceTimersByTime(LYRICS_TRANSLATION_POLL_MS * 2);
    });
    expect(remote.mutate).toHaveBeenCalledTimes(2);

    remote.data = payload("ready");
    await render();
    remote.mutate.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(LYRICS_TRANSLATION_POLL_MS * 3);
    });
    expect(remote.mutate).not.toHaveBeenCalled();
    expect(host.textContent).toContain("아이우에오");
  });
});
