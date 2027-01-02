import { beforeEach, describe, expect, it, vi } from "vitest";

const { playMock, getMock } = vi.hoisted(() => ({ playMock: vi.fn(), getMock: vi.fn() }));

vi.mock("@/lib/api-guards", () => ({
  authorizeDashboardAdmin: vi.fn(),
  authorizeGuildManage: vi.fn(),
  authorizeGuildMember: vi.fn(async () => ({ ok: true, userId: "user-1", accessToken: "token" })),
  authorizeUser: vi.fn(),
  deniedGuildManage: vi.fn(),
  deniedGuildMember: vi.fn(),
  deniedUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  READ_RATE: { limit: 30, windowMs: 60_000 },
  WRITE_RATE: { limit: 12, windowMs: 60_000 },
  guardRateLimit: vi.fn(async () => null),
  rateKey: vi.fn((key: string) => key),
}));
vi.mock("@/lib/data-api/player-web", () => ({ requestPlayerPlayChart: playMock }));
vi.mock("@/lib/data-api/client", async (original) => ({ ...(await original<object>()), forwardDataApiGet: getMock }));

import { GET } from "../charts/[chartId]/route";

import { POST } from "./route";

const id = "123456789012345678";
const play = (body: unknown) =>
  POST(
    new Request(`http://localhost/api/servers/${id}/player/play-chart`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
const load = (chartId: string) => GET(new Request(`http://localhost/api/servers/${id}/player/charts/${chartId}`), { params: Promise.resolve({ id, chartId }) });

beforeEach(() => {
  vi.clearAllMocks();
  playMock.mockResolvedValue({ ok: true, play: { status: "started", title: "멜론 TOP100", count: 10 } });
  getMock.mockResolvedValue({ ok: true, data: { id: "melon", fetchedAt: 1, entries: [] } });
});

describe("chart routes", () => {
  it("아는 차트와 1~100위만 재생해요", async () => {
    expect((await play({ chartId: "melon", count: 10 })).status).toBe(200);
    expect(playMock).toHaveBeenCalledExactlyOnceWith(id, "user-1", "melon", 10);
    expect((await play({ chartId: "nope", count: 10 })).status).toBe(400);
    expect((await play({ chartId: "melon", count: 101 })).status).toBe(400);
  });

  it("모르는 차트는 data-api에 묻지 않아요", async () => {
    expect((await load("..%2Fplayer")).status).toBe(404);
    expect(getMock).not.toHaveBeenCalled();
    expect((await load("melon")).status).toBe(200);
    expect(getMock).toHaveBeenCalledWith("/v1/charts/melon");
  });

  it("차트를 못 받으면 이유를 알려요", async () => {
    getMock.mockResolvedValue({ ok: false, status: 502, message: null });
    const response = await load("melon");
    expect(response.status).toBe(502);
    expect((await response.json()).error).toContain("차트를 불러올 수 없어요");
  });
});
