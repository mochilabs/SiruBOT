// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";

import PlayerLiveTab from "./player-live-tab";

const remote = vi.hoisted(() => ({ data: undefined as unknown, error: null as Error | null, mutate: vi.fn() }));
vi.mock("swr", () => ({ default: () => ({ ...remote, isLoading: !remote.data && !remote.error }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/servers/guild-a", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated" }) }));
vi.mock("@/hooks/use-session-redirect", () => ({ useSessionExpiredRedirect: () => vi.fn() }));
vi.mock("./lyrics-panel", () => ({ LyricsPanel: () => null }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ error: vi.fn() }) }));

class Source {
  static instances: Source[] = [];
  listeners = new Map<string, (event: MessageEvent) => void>();
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(readonly url: string) { Source.instances.push(this); }
  addEventListener(type: string, listener: (event: MessageEvent) => void) { this.listeners.set(type, listener); }
  emit(data: unknown) { this.listeners.get("state")?.(new MessageEvent("state", { data: JSON.stringify(data) })); }
}

const player: LivePlayerState = {
  guildId: "guild-a", playing: true, paused: false, volume: 100, repeatMode: "off",
  trackTitle: "서버 A의 곡", trackAuthor: "아티스트", artworkUrl: null,
  durationMs: 180000, positionMs: 10000, isStream: false, sourceName: null,
  requesterName: null, queueLength: 0, queue: [], updatedAt: Date.now(), ageMs: 0, stale: false,
};
const snapshot = (state = player) => ({ player: state, hub: { guilds: 1, subscribed: true, staleMs: 10000 } });
let root: Root;
let element: HTMLDivElement;
async function render(guildId = "guild-a") {
  await act(async () => { root.render(<PlayerLiveTab guildId={guildId} />); });
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("EventSource", Source);
  remote.data = undefined;
  remote.error = null;
  remote.mutate.mockReset();
  Source.instances = [];
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  element.remove();
  vi.unstubAllGlobals();
});

describe("live player context and recovery", () => {
  it("shows the HTTP snapshot while the first stream event is pending", async () => {
    remote.data = snapshot();
    await render();
    expect(element.textContent).toContain("서버 A의 곡");
  });

  it("clears old guild state and ignores queued events from the closed stream", async () => {
    await render();
    const old = Source.instances[0];
    await act(async () => { old.emit(snapshot()); });
    expect(element.textContent).toContain("서버 A의 곡");
    await render("guild-b");
    expect(old.close).toHaveBeenCalledOnce();
    expect(element.textContent).not.toContain("서버 A의 곡");
    await act(async () => { old.emit(snapshot()); });
    expect(element.textContent).not.toContain("서버 A의 곡");
  });

  it("provides a working retry action for an initial HTTP error", async () => {
    remote.error = new Error("offline");
    await render();
    expect(element.textContent).toContain("라이브 상태 불러오기 실패");
    const retry = [...element.querySelectorAll("button")].find((button) => button.textContent === "다시 시도");
    expect(retry).toBeDefined();
    await act(async () => { retry?.click(); });
    expect(remote.mutate).toHaveBeenCalledOnce();
  });

  it("disables commands for a stale snapshot and labels the queue as uncertain", async () => {
    await render();
    await act(async () => { Source.instances[0].emit(snapshot({ ...player, stale: true })); });
    expect(element.querySelector('button[aria-label="일시정지"]')?.hasAttribute("disabled")).toBe(true);
    expect(element.textContent).toContain("연결 끊김 · 마지막 상태 표시 중");
  });

  it("marks a frame stale once no newer frame arrives within staleMs", async () => {
    vi.useFakeTimers();
    try {
      await render();
      await act(async () => { Source.instances[0].emit(snapshot({ ...player, playing: false })); });
      expect(element.textContent).not.toContain("마지막으로 확인한 재생 정보");
      await act(async () => { vi.advanceTimersByTime(11_000); });
      expect(element.textContent).toContain("연결 끊김 · 마지막 상태 표시 중");
    } finally {
      vi.useRealTimers();
    }
  });

  it("advances the elapsed time between frames while playing", async () => {
    vi.useFakeTimers();
    try {
      await render();
      await act(async () => { Source.instances[0].emit(snapshot()); });
      expect(element.textContent).toContain("0:10");
      await act(async () => { vi.advanceTimersByTime(3_000); });
      expect(element.textContent).toContain("0:13");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows pause immediately and keeps it once the snapshot confirms", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ok: true })));
    await render();
    await act(async () => { Source.instances[0].emit(snapshot()); });
    await act(async () => { element.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')?.click(); });
    expect(element.querySelector('button[aria-label="재생"]')).not.toBeNull();
    expect(element.querySelector<HTMLButtonElement>('button[aria-label="재생"]')?.disabled).toBe(false);
    await act(async () => { Source.instances[0].emit(snapshot({ ...player, paused: true })); });
    expect(element.querySelector('button[aria-label="재생"]')).not.toBeNull();
  });

  it("rolls the pause guess back when the command fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "x" }, { status: 500 })));
    await render();
    await act(async () => { Source.instances[0].emit(snapshot()); });
    await act(async () => { element.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')?.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
    expect(element.querySelector('button[aria-label="일시정지"]')).not.toBeNull();
  });

  it("sends nothing when pause is toggled back before the debounce ends", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await render();
    await act(async () => { Source.instances[0].emit(snapshot()); });
    await act(async () => { element.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')!.click(); });
    await act(async () => { element.querySelector<HTMLButtonElement>('button[aria-label="재생"]')!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps controls enabled while a command is in flight and sends only the last pause intent", async () => {
    let resolve!: (response: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>((done) => { resolve = done; }));
    vi.stubGlobal("fetch", fetch);
    await render();
    await act(async () => { Source.instances[0].emit(snapshot()); });
    const pause = element.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')!;
    await act(async () => { pause.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
    expect(fetch).toHaveBeenCalledTimes(1);
    const resume = element.querySelector<HTMLButtonElement>('button[aria-label="재생"]')!;
    expect(resume.disabled).toBe(false);
    await act(async () => { resume.click(); });
    expect(element.querySelector('button[aria-label="일시정지"]')).not.toBeNull();
    await act(async () => { resolve(Response.json({ ok: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("disables controls while reconnecting and restores them after a valid event", async () => {
    await render();
    const source = Source.instances[0];
    await act(async () => { source.emit(snapshot()); source.onerror?.(); });
    expect(element.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')?.disabled).toBe(true);
    expect(element.textContent).toContain("연결 끊김 · 마지막 상태 표시 중");
    await act(async () => { source.onopen?.(); });
    expect(element.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')?.disabled).toBe(true);
    await act(async () => { source.emit(snapshot()); });
    expect(element.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')?.disabled).toBe(false);
  });

  it("syncs filter toggles and EQ bands from SSE state updates", async () => {
    await render();
    const source = Source.instances[0];
    await act(async () => {
      source.emit(
        snapshot({
          ...player,
          filters: {
            toggles: ["nightcore"],
            eq: [4.5, 0, 0, 0, 0, 0, 0, 0, 0, -2],
            eqPreset: { kind: "builtin", id: "bass", name: "베이스", modified: true },
          },
        }),
      );
    });
    const trigger = element.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    expect(trigger.textContent).toContain("나이트코어, EQ 베이스 (수정됨)");
    await act(async () => {
      trigger.click();
    });
    const nightcoreBtn = [...document.body.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "나이트코어",
    );
    expect(nightcoreBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(document.body.textContent).toContain("+4.5 dB");
    expect(document.body.textContent).toContain("-2.0 dB");
  });
});
