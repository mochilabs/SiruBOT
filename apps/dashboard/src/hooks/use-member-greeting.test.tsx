// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_GREETINGS } from "@sirubot/utils/memberGreeting";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GreetingPair } from "@/types/member-greeting";

import { useGreetingKind } from "./use-member-greeting";

const remote = vi.hoisted(() => ({ pair: null as GreetingPair | null, mutate: vi.fn() }));
vi.mock("swr", () => ({ default: () => ({ data: remote.pair, mutate: remote.mutate, isLoading: false }) }));
vi.mock("@/hooks/use-session-redirect", () => ({ useSessionExpiredRedirect: () => vi.fn() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated" }) }));

const saved: GreetingPair = { welcome: { ...DEFAULT_GREETINGS.welcome, channelId: "202" }, goodbye: null };
let root: Root;
let element: HTMLDivElement;

const bodies = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  remote.pair = saved;
  remote.mutate.mockReset();
  element = document.createElement("div");
  document.body.append(element);
  root = createRoot(element);
});

afterEach(async () => {
  await act(async () => root.unmount());
  element.remove();
  vi.unstubAllGlobals();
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
    expect(remote.mutate).toHaveBeenCalledWith(response, { revalidate: false });
    expect(kindState.draft?.enabled).toBe(true);
    expect(kindState.draft?.template).toBe("초안 문구");
  });

  it("serializes commitEnabled writes so the second one builds on the first result", async () => {
    await act(async () => root.render(<KindProbe kind="welcome" />));
    let latest = saved;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      latest = { ...latest, ...JSON.parse(init.body as string) };
      return new Response(JSON.stringify(latest), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await act(async () => {
      await Promise.all([kindState.commitEnabled("enabled", true), kindState.commitEnabled("useImage", false)]);
    });

    const [, second] = bodies(fetchMock);
    expect(second.welcome).toMatchObject({ enabled: true, useImage: false });
  });

  it("leaves the draft untouched when commitEnabled fails", async () => {
    await act(async () => root.render(<KindProbe kind="welcome" />));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "실패" }), { status: 500 })));

    await act(async () => {
      await kindState.commitEnabled("enabled", true).catch(() => undefined);
    });

    expect(kindState.draft?.enabled).toBe(false);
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

  it("ignores edits while saving so they are not lost when the saved value comes back", async () => {
    await act(async () => root.render(<KindProbe kind="welcome" />));
    let respond!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { respond = resolve; })));

    await act(async () => kindState.patch({ ...kindState.draft!, template: "저장 문구" }));
    let request!: Promise<unknown>;
    await act(async () => { request = kindState.save(); });
    await act(async () => kindState.patch({ ...kindState.draft!, template: "저장 중에 쓴 문구" }));
    expect(kindState.saving).toBe(true);
    expect(kindState.draft?.template).toBe("저장 문구");

    await act(async () => {
      respond(new Response(JSON.stringify({ ...saved, welcome: { ...saved.welcome, template: "저장 문구" } }), { status: 200 }));
      await request;
    });
    await act(async () => kindState.patch({ ...kindState.draft!, template: "저장 뒤 문구" }));
    expect(kindState.draft?.template).toBe("저장 뒤 문구");
  });

  it("refreshes the session once and saves again on 401", async () => {
    await act(async () => root.render(<KindProbe kind="welcome" />));
    let writes = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/auth/session") return new Response(JSON.stringify({ user: { id: "1" } }), { status: 200 });
      writes += 1;
      return writes === 1 ? new Response("{}", { status: 401 }) : new Response(JSON.stringify(saved), { status: 200 });
    }));

    await act(async () => kindState.patch({ ...kindState.draft!, template: "저장 문구" }));
    await act(async () => { await kindState.save(); });
    expect(writes).toBe(2);
  });
});
