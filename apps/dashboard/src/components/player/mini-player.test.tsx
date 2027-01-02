// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useMiniPlayerStore } from "@/store/use-mini-player-store";

import { MiniPlayer } from "./mini-player";

const remote = vi.hoisted(() => ({ active: undefined as unknown, voice: undefined as unknown, path: "/", player: null as unknown, subscribed: [] as string[] }));
vi.mock("next/navigation", () => ({ usePathname: () => remote.path }));
vi.mock("@/lib/swr", () => ({ createApiFetcher: () => vi.fn(), useAuthedSWR: (key: string | null) => ({ data: key ? remote.active : undefined, mutate: vi.fn() }) }));
vi.mock("./voice-context", () => ({ useVoiceContext: () => ({ data: remote.voice }) }));
vi.mock("./use-live-player", () => ({
  useLivePlayer: (guildId: string) => {
    remote.subscribed.push(guildId);
    return { data: { player: remote.player }, player: remote.player, receivedAt: 0, unavailable: false };
  },
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ error: vi.fn() }) }));

let root: Root;
let element: HTMLDivElement;
const render = async () => {
  await act(async () => { root.render(<MiniPlayer />); });
};
const bar = () => document.body.querySelector('[aria-label="미니 플레이어"]');

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.assign(remote, {
    active: { guildId: "g1", leftGuildIds: [] },
    voice: { voice: { inVoice: true, sharesBotVoice: true, canControl: true } },
    path: "/",
    player: { playing: true, paused: false, repeatMode: "off", trackTitle: "재생 곡", trackAuthor: "가수", artworkUrl: null, durationMs: 1000, positionMs: 0, isStream: false, stale: false },
    subscribed: [],
  });
  useMiniPlayerStore.setState({ dismissedGuildId: null });
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("MiniPlayer", () => {
  it("shows the discovered guild with its controls", async () => {
    await render();
    expect(bar()?.textContent).toContain("재생 곡");
    expect(bar()?.querySelector('a[href="/player/g1"]')).not.toBeNull();
    expect(bar()?.querySelector<HTMLButtonElement>('button[aria-label="다음 곡"]')?.disabled).toBe(false);
  });

  it("opens no live connection for someone outside the voice channel", async () => {
    remote.active = { guildId: null, leftGuildIds: ["g1"] };
    await render();
    expect(bar()).toBeNull();
    expect(remote.subscribed).toEqual([]);
  });

  it.each(["/player/g1", "/login", "/invite", "/embeds/x", "/verify/token"])("stays away on %s", async (path) => {
    remote.path = path;
    await render();
    expect(bar()).toBeNull();
  });

  it("disables controls and says why without permission", async () => {
    remote.voice = { voice: { inVoice: true, sharesBotVoice: true, canControl: false } };
    await render();
    expect(bar()?.querySelector<HTMLButtonElement>('button[aria-label="일시정지"]')?.disabled).toBe(true);
    expect(bar()?.textContent).toContain("DJ 역할이 있거나 혼자 들을 때 제어할 수 있어요");
  });

  it("stays closed until the user has been seen leaving the voice channel", async () => {
    await render();
    await act(async () => { bar()!.querySelector<HTMLButtonElement>('button[aria-label="미니 플레이어 닫기"]')!.click(); });
    expect(bar()).toBeNull();
    remote.active = { guildId: null, leftGuildIds: [] };
    await render();
    remote.active = { guildId: "g1", leftGuildIds: [] };
    await render();
    expect(bar()).toBeNull();
    remote.active = { guildId: null, leftGuildIds: ["g1"] };
    await render();
    remote.active = { guildId: "g1", leftGuildIds: [] };
    await render();
    expect(bar()).not.toBeNull();
  });
});
