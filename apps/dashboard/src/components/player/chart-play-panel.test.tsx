// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChartPlayPanel } from "./chart-play-panel";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const chart = vi.hoisted(() => ({
  id: "melon",
  fetchedAt: 1,
  entries: Array.from({ length: 100 }, (_, index) => ({ rank: index + 1, title: `곡 ${index + 1}`, artist: "가수" })),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => toast }));
vi.mock("@/lib/swr", () => ({ createApiFetcher: () => vi.fn(), useGuildResource: () => ({ data: chart, isLoading: false, mutate: vi.fn() }) }));

let root: Root;
let host: HTMLDivElement;
const button = (label: string) => [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === label)!;
const render = (canPlay: boolean) => act(async () => root.render(<ChartPlayPanel guildId="g" canPlay={canPlay} />));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("ChartPlayPanel", () => {
  it("고른 순위까지 보여 주고 그만큼 재생해요", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true, play: { status: "queued", title: "멜론 TOP100", count: 29 } }));
    vi.stubGlobal("fetch", fetchMock);
    await render(true);
    expect(host.querySelectorAll("li")).toHaveLength(10);
    await act(async () => button("30위").click());
    expect(host.querySelectorAll("li")).toHaveLength(30);
    await act(async () => button("30위까지 재생").click());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/servers/g/player/play-chart");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ chartId: "melon", count: 30 });
    expect(toast.success).toHaveBeenCalledWith("대기열에 추가했어요.", "멜론 TOP100, 29곡");
  });

  it("곡을 넣을 수 없으면 순위만 보여 줘요", async () => {
    await render(false);
    expect(host.textContent).toContain("곡 1");
    expect(button("10위까지 재생").disabled).toBe(true);
  });
});
