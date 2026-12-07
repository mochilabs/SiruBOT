// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_GREETINGS, type GreetingConfig } from "@sirubot/utils/memberGreeting";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GreetingPair } from "@/types/member-greeting";

import { useGreetingKind, useMemberGreeting } from "./use-member-greeting";

const remote = vi.hoisted(() => ({ pair: null as GreetingPair | null, mutate: vi.fn() }));
vi.mock("swr", () => ({ default: () => ({ data: remote.pair, mutate: remote.mutate, isLoading: false }) }));
vi.mock("@/hooks/use-session-redirect", () => ({ useSessionExpiredRedirect: () => vi.fn() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated" }) }));

const saved: GreetingPair = { welcome: { ...DEFAULT_GREETINGS.welcome, channelId: "202" }, goodbye: null };
let current: ReturnType<typeof useMemberGreeting>;
let root: Root;
let element: HTMLDivElement;

function Probe() {
  const state = useMemberGreeting("guild-a");
  useEffect(() => {
    current = state;
  });
  return null;
}

const bodies = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  remote.pair = saved;
  remote.mutate.mockReset();
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
  await act(async () => root.render(<Probe />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  element.remove();
  vi.unstubAllGlobals();
});

describe("commitEnabled", () => {
  it("patches the saved config with only that field and keeps other drafts", async () => {
    const response = { ...saved, welcome: { ...saved.welcome!, enabled: true } };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(response), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => current.patchKind("welcome", { ...current.drafts.welcome!, template: "draft text" } as GreetingConfig));

    await act(async () => {
      await current.commitEnabled("welcome", "enabled", true);
    });

    expect(bodies(fetchMock)).toEqual([{ welcome: { ...saved.welcome, enabled: true } }]);
    expect(remote.mutate).toHaveBeenCalledWith(response, { revalidate: false });
    expect(current.drafts.welcome?.enabled).toBe(true);
    expect(current.drafts.welcome?.template).toBe("draft text");
  });

  it("serializes writes so the second one builds on the first result", async () => {
    let latest = saved;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      latest = { ...latest, ...JSON.parse(init.body as string) };
      return new Response(JSON.stringify(latest), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      await Promise.all([current.commitEnabled("welcome", "enabled", true), current.commitEnabled("welcome", "useImage", false)]);
    });

    const [, second] = bodies(fetchMock);
    expect(second.welcome).toMatchObject({ enabled: true, useImage: false });
  });

  it("leaves drafts untouched when the write fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "실패" }), { status: 500 })));

    await act(async () => {
      await current.commitEnabled("welcome", "enabled", true).catch(() => undefined);
    });

    expect(current.drafts.welcome?.enabled).toBe(false);
  });

  it("serializes save() with commitEnabled() and updates latest saved pair synchronously", async () => {
    let latest = saved;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      latest = { ...latest, ...JSON.parse(init.body as string) };
      return new Response(JSON.stringify(latest), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => current.patchKind("welcome", { ...current.drafts.welcome!, template: "saved text" } as GreetingConfig));

    await act(async () => {
      await Promise.all([current.save(), current.commitEnabled("welcome", "enabled", true)]);
    });

    const [, second] = bodies(fetchMock);
    expect(second.welcome).toMatchObject({ template: "saved text", enabled: true });
  });
});

describe("useGreetingKind", () => {
  let kindState: ReturnType<typeof useGreetingKind>;

  function KindProbe({ kind }: { kind: "welcome" | "goodbye" }) {
    const state = useGreetingKind("guild-a", kind);
    useEffect(() => {
      kindState = state;
    });
    return null;
  }

  it("saves only the active kind via partial PATCH", async () => {
    await act(async () => root.render(<KindProbe kind="goodbye" />));
    const response: GreetingPair = {
      ...saved,
      goodbye: { ...DEFAULT_GREETINGS.goodbye, channelId: "303", template: "잘 가요" },
    };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(response), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => kindState.patch({ ...kindState.draft!, channelId: "303", template: "잘 가요" }));
    expect(kindState.dirty).toBe(true);

    await act(async () => {
      await kindState.save();
    });

    const [body] = bodies(fetchMock);
    expect(Object.keys(body)).toEqual(["goodbye"]);
    expect(body.goodbye).toMatchObject({ channelId: "303", template: "잘 가요" });
    expect(remote.mutate).toHaveBeenCalledWith(response, { revalidate: false });
  });

  it("commitEnabled updates only the toggled field and keeps unsaved draft changes", async () => {
    await act(async () => root.render(<KindProbe kind="welcome" />));
    const response: GreetingPair = { ...saved, welcome: { ...saved.welcome!, enabled: true } };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(response), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => kindState.patch({ ...kindState.draft!, template: "초안 문구" }));
    await act(async () => {
      await kindState.commitEnabled("enabled", true);
    });

    expect(bodies(fetchMock)).toEqual([{ welcome: { ...saved.welcome, enabled: true } }]);
    expect(kindState.draft?.enabled).toBe(true);
    expect(kindState.draft?.template).toBe("초안 문구");
  });

  it("serializes save() with commitEnabled() on the active kind", async () => {
    await act(async () => root.render(<KindProbe kind="welcome" />));
    let latest = saved;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      latest = { ...latest, ...JSON.parse(init.body as string) };
      return new Response(JSON.stringify(latest), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => kindState.patch({ ...kindState.draft!, template: "저장 문구" }));
    await act(async () => {
      await Promise.all([kindState.save(), kindState.commitEnabled("enabled", true)]);
    });

    const [first, second] = bodies(fetchMock);
    expect(Object.keys(first)).toEqual(["welcome"]);
    expect(second.welcome).toMatchObject({ template: "저장 문구", enabled: true });
  });
});
