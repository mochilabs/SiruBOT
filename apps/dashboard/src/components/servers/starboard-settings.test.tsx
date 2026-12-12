// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { STARBOARD_SETTINGS_DEFAULTS, type StarboardSettings as Settings } from "@sirubot/utils/starboard";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StarboardSettings } from "./starboard-settings";

const remote = vi.hoisted(() => ({ data: null as unknown, mutate: vi.fn() }));
vi.mock("@/lib/swr", () => ({
  createApiFetcher: () => vi.fn(),
  useGuildResource: () => ({ data: remote.data, error: undefined, isLoading: false, mutate: remote.mutate, guildUrl: "/api/servers/g/starboard", redirectToLogin: vi.fn() }),
}));
vi.mock("@/hooks/use-guild-settings", () => ({ useGuildChannels: () => ({ channels: [], error: null, reload: vi.fn() }) }));
vi.mock("@/lib/notify", () => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

const headSwitch = () => host.querySelector<HTMLElement>('[role="switch"][aria-label="스타보드 켜기"]')!;
const render = () => act(async () => root.render(<StarboardSettings guildId="g" />));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fetchMock = vi.fn(async (_url: string, init: RequestInit) => new Response(init.body as string, { status: 200 }));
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

describe("starboard head switch", () => {
  it("writes channelId null instantly when turned off", async () => {
    remote.data = { ...STARBOARD_SETTINGS_DEFAULTS, channelId: "202" } satisfies Settings;
    await render();
    expect(headSwitch().getAttribute("aria-checked")).toBe("true");

    await act(async () => headSwitch().click());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ channelId: null });
    expect(fetchMock.mock.calls[0]![1].method).toBe("PUT");
  });

  it("shows the starboard off notice and keeps settings visible when turned off", async () => {
    remote.data = STARBOARD_SETTINGS_DEFAULTS;
    await render();

    expect(headSwitch().getAttribute("aria-checked")).toBe("false");
    expect(host.textContent).toContain("꺼져 있어요. 스타보드 채널을 고르고 저장하면 켜져요.");
    expect(host.textContent).toContain("스타보드 채널");
    expect(host.textContent).toContain("본인 반응 제외");
  });

  it("turns on as pending without any request and flags the channel field", async () => {
    remote.data = STARBOARD_SETTINGS_DEFAULTS;
    await render();

    await act(async () => headSwitch().click());

    expect(fetchMock).not.toHaveBeenCalled();
    expect(headSwitch().getAttribute("aria-checked")).toBe("true");
    expect(host.textContent).not.toContain("꺼져 있어요. 스타보드 채널을 고르고 저장하면 켜져요.");
    expect(host.textContent).toContain("스타보드 채널을 골라 주세요.");
  });
});
