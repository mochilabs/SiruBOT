// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getLiveStreamSnapshot, subscribeLiveStream } from "./live-stream-store";

class Source {
  static instances: Source[] = [];
  static CLOSED = 2;
  readyState = 1;
  listeners = new Map<string, (event: MessageEvent) => void>();
  onerror: (() => void) | null = null;
  close = vi.fn(() => { this.readyState = 2; });
  constructor(readonly url: string) { Source.instances.push(this); }
  addEventListener(type: string, listener: (event: MessageEvent) => void) { this.listeners.set(type, listener); }
  emit(data: unknown) { this.listeners.get("state")?.(new MessageEvent("state", { data: JSON.stringify(data) })); }
}

const frame = { player: null, hub: { guilds: 1, subscribed: true, staleMs: 10000 } };

function setVisibility(state: "hidden" | "visible") {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", Source);
  Source.instances = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("live stream store", () => {
  it("shares one connection per guild and closes it with the last subscriber", () => {
    const first = subscribeLiveStream("g1", vi.fn());
    const second = subscribeLiveStream("g1", vi.fn());
    expect(Source.instances).toHaveLength(1);
    first();
    expect(Source.instances[0].close).not.toHaveBeenCalled();
    second();
    expect(Source.instances[0].close).toHaveBeenCalledOnce();
    expect(getLiveStreamSnapshot("g1").payload).toBeNull();
  });

  it("notifies every subscriber of a frame", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = subscribeLiveStream("g1", a);
    const offB = subscribeLiveStream("g1", b);
    Source.instances[0].emit(frame);
    expect(a).toHaveBeenCalled();
    expect(b).toHaveBeenCalled();
    expect(getLiveStreamSnapshot("g1")).toMatchObject({ connected: true, mode: "stream", payload: frame });
    offA();
    offB();
  });

  it("reconnects when the tab returns after being hidden for a while", () => {
    const off = subscribeLiveStream("g1", vi.fn());
    Source.instances[0].emit(frame);
    setVisibility("hidden");
    vi.advanceTimersByTime(10_000);
    setVisibility("visible");
    expect(Source.instances).toHaveLength(2);
    expect(Source.instances[0].close).toHaveBeenCalled();
    Source.instances[0].emit({ ...frame, hub: { ...frame.hub, guilds: 9 } });
    expect(getLiveStreamSnapshot("g1").payload?.hub.guilds).toBe(1);
    Source.instances[1].emit({ ...frame, hub: { ...frame.hub, guilds: 2 } });
    expect(getLiveStreamSnapshot("g1").payload?.hub.guilds).toBe(2);
    off();
  });

  it("does not reconnect on a quick tab switch", () => {
    const off = subscribeLiveStream("g1", vi.fn());
    setVisibility("hidden");
    vi.advanceTimersByTime(1_000);
    setVisibility("visible");
    expect(Source.instances).toHaveLength(1);
    off();
  });

  it("falls back to polling when the stream never delivers, then retries the stream", () => {
    const off = subscribeLiveStream("g1", vi.fn());
    Source.instances[0].onerror?.();
    expect(getLiveStreamSnapshot("g1").mode).toBe("polling");
    vi.advanceTimersByTime(30_000);
    expect(Source.instances).toHaveLength(2);
    Source.instances[1].emit(frame);
    expect(getLiveStreamSnapshot("g1")).toMatchObject({ mode: "stream", connected: true });
    off();
  });
});
