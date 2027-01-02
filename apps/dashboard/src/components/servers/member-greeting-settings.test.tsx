// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_GREETINGS } from "@sirubot/utils/memberGreeting";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GreetingPair } from "@/types/member-greeting";

import { MemberGreetingSettings } from "./member-greeting-settings";

const remote = vi.hoisted(() => ({ pair: null as GreetingPair | null, mutate: vi.fn() }));
vi.mock("@/lib/swr", () => ({
  createApiFetcher: () => vi.fn(),
  fetchWithSessionRetry: (url: string, init: RequestInit) => fetch(url, init),
  useGuildResource: (_guildId: string, path: string) =>
    path === "/greeting"
      ? { data: remote.pair, error: undefined, isLoading: false, mutate: remote.mutate, guildUrl: "/api/servers/g/greeting", redirectToLogin: vi.fn() }
      : { data: { channels: [{ id: "202", name: "환영", type: 0, parentId: null, position: 0 }] }, error: undefined, isLoading: false, mutate: vi.fn(), guildUrl: "/api/servers/g/channels", redirectToLogin: vi.fn() },
}));
vi.mock("@/lib/notify", () => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));
vi.mock("./member-greeting/greeting-image-edit-card", () => ({ GreetingImageEditCard: () => null }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("./member-greeting/use-greeting-svg", () => ({ useGreetingSvg: () => ({ src: null, error: false }) }));

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const next = { ...remote.pair, ...JSON.parse(init.body as string) };
    remote.pair = next;
    return new Response(JSON.stringify(next), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  remote.mutate.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("MemberGreetingSettings", () => {
  it("renders a standalone screen for welcome without in-screen Tabs and toggles welcome via PATCH", async () => {
    remote.pair = { welcome: { ...DEFAULT_GREETINGS.welcome, enabled: false, channelId: "202" }, goodbye: null };
    await act(async () => root.render(<MemberGreetingSettings guildId="g" visible guildName="테스트" kind="welcome" />));

    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector("h2")?.textContent).toBe("환영 메시지");
    expect(host.querySelector("header")?.textContent).toContain("꺼짐");

    const headSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="환영 메시지 켜기"]')!;
    await act(async () => headSwitch.click());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(Object.keys(body)).toEqual(["welcome"]);
    expect(body.welcome.enabled).toBe(true);
  });

  it("renders a standalone screen for goodbye and enters pending enable when channel is missing", async () => {
    remote.pair = { welcome: null, goodbye: { ...DEFAULT_GREETINGS.goodbye, enabled: false, channelId: null } };
    await act(async () => root.render(<MemberGreetingSettings guildId="g" visible guildName="테스트" kind="goodbye" />));

    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector("h2")?.textContent).toBe("작별 메시지");

    const headSwitch = host.querySelector<HTMLElement>('[role="switch"][aria-label="작별 메시지 켜기"]')!;
    await act(async () => headSwitch.click());

    expect(fetchMock).not.toHaveBeenCalled();
    expect(headSwitch.getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).toContain("켜려면 메시지 채널을 골라 주세요.");
  });
});
