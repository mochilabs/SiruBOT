// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import WebPlayerSection from "./web-player-section";

vi.mock("@/components/player/player-live-tab", () => ({ default: () => <p>라이브</p> }));
vi.mock("@/app/player/[id]/player-client", () => ({ PlayerClient: () => <p>재생 기록</p> }));
vi.mock("@/components/player/playlist-play-picker", () => ({ PlaylistPlayPicker: () => null }));
vi.mock("./voice-context", () => ({ useVoiceContext: () => ({ data: undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/hooks/use-window-class", () => ({ useMinWidth: () => true }));
vi.mock("react-intersection-observer", () => ({ useInView: () => ({ ref: vi.fn(), inView: false }) }));

let root: Root;
let element: HTMLDivElement;
beforeEach(() => {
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
    expect(support?.textContent).toContain("재생 기록");
    expect(grid?.firstElementChild?.textContent).toContain("라이브");
  });

  it("leaves card padding to the padding variant", async () => {
    await act(async () => { root.render(<WebPlayerSection guildId="guild-a" />); });
    const card = element.querySelector('[data-slot="card"]') ?? element.querySelector("aside > div > div");
    expect(card?.className).not.toMatch(/(^|\s)(sm:)?p-6(\s|$)/);
  });
});
