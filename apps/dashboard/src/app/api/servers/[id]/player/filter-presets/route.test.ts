import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchMock, saveMock, deleteMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  saveMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock("@/lib/api-guards", () => ({
  authorizeDashboardAdmin: vi.fn(),
  authorizeGuildManage: vi.fn(),
  authorizeGuildMember: vi.fn(async () => ({
    ok: true,
    userId: "user-1",
    accessToken: "token",
  })),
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

vi.mock("@/lib/data-api/player-web", () => ({
  fetchPlayerFilterPresets: fetchMock,
  savePlayerFilterPreset: saveMock,
  deletePlayerFilterPreset: deleteMock,
}));

import { DELETE, GET, POST } from "./route";

const guildId = "123456789012345678";
const presetId = "11111111-1111-4111-8111-111111111111";
const samplePreset = {
  id: presetId,
  name: "커스텀",
  bands: [2, 1, 0, 0, 0, 0, 0, 1, 2, 3],
};

function makeReq(method: string, body?: unknown): Request {
  return new Request(`http://localhost/api/servers/${guildId}/player/filter-presets`, {
    method,
    ...(body !== undefined
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("filter-presets route", () => {
  it("GET은 사용자의 프리셋 목록을 반환해요", async () => {
    fetchMock.mockResolvedValue({ ok: true, presets: [samplePreset], status: 200 });

    const res = await GET(makeReq("GET"), {
      params: Promise.resolve({ id: guildId }),
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ presets: [samplePreset] });
    expect(fetchMock).toHaveBeenCalledWith(guildId, "user-1");
  });

  it("GET 실패 시 data-api 상태와 오류 메시지를 반환해요", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      error: "봇 응답 시간 초과",
      status: 502,
    });

    const res = await GET(makeReq("GET"), {
      params: Promise.resolve({ id: guildId }),
    });

    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toEqual({ error: "봇 응답 시간 초과" });
  });

  it("POST는 새 프리셋을 저장하고 반환해요", async () => {
    saveMock.mockResolvedValue({ ok: true, preset: samplePreset, status: 200 });

    const res = await POST(
      makeReq("POST", { name: "  커스텀  ", bands: samplePreset.bands }),
      { params: Promise.resolve({ id: guildId }) },
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ preset: samplePreset });
    expect(saveMock).toHaveBeenCalledWith(guildId, "user-1", {
      presetId: undefined,
      name: "커스텀",
      bands: samplePreset.bands,
    });
  });

  it("POST는 이름 길이(32자) 또는 밴드 개수(10개) 위반 시 400을 반환해요", async () => {
    const longNameRes = await POST(
      makeReq("POST", { name: "a".repeat(33), bands: samplePreset.bands }),
      { params: Promise.resolve({ id: guildId }) },
    );
    expect(longNameRes.status).toBe(400);

    const badBandsRes = await POST(
      makeReq("POST", { name: "짧은이름", bands: [0, 1] }),
      { params: Promise.resolve({ id: guildId }) },
    );
    expect(badBandsRes.status).toBe(400);
    expect(saveMock).not.toHaveBeenCalled();
  });

  it("DELETE는 UUID를 검증하고 삭제 결과를 반환해요", async () => {
    deleteMock.mockResolvedValue({ ok: true, status: 200 });

    const res = await DELETE(makeReq("DELETE", { presetId }), {
      params: Promise.resolve({ id: guildId }),
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
    expect(deleteMock).toHaveBeenCalledWith(guildId, "user-1", presetId);
  });

  it("DELETE는 잘못된 presetId면 400을 반환해요", async () => {
    const res = await DELETE(makeReq("DELETE", { presetId: "not-a-uuid" }), {
      params: Promise.resolve({ id: guildId }),
    });

    expect(res.status).toBe(400);
    expect(deleteMock).not.toHaveBeenCalled();
  });
});
