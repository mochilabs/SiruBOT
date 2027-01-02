import { beforeEach, describe, expect, it, vi } from "vitest";

const { controlMock } = vi.hoisted(() => ({
  controlMock: vi.fn(),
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
  PLAYER_CONTROL_RATE: { limit: 40, windowMs: 60_000 },
  guardRateLimit: vi.fn(async () => null),
  rateKey: vi.fn((key: string) => key),
}));

vi.mock("@/lib/data-api/player-web", () => ({
  requestPlayerControl: controlMock,
}));

import { POST } from "./route";

const guildId = "123456789012345678";
const validUuid = "11111111-1111-4111-8111-111111111111";

function makeReq(body: unknown): Request {
  return new Request(`http://localhost/api/servers/${guildId}/player/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  controlMock.mockResolvedValue({ ok: true, status: 200 });
});

describe("player command route — filter actions", () => {
  it("filter-toggles 명령을 검증하고 전달해요", async () => {
    const res = await POST(
      makeReq({ action: "filter-toggles", toggles: ["nightcore", "karaoke"] }),
      { params: Promise.resolve({ id: guildId }) },
    );

    expect(res.status).toBe(200);
    expect(controlMock).toHaveBeenCalledWith(guildId, "user-1", "filter-toggles", {
      value: undefined,
      index: undefined,
      from: undefined,
      to: undefined,
      positionMs: undefined,
      toggles: ["nightcore", "karaoke"],
      bands: undefined,
      presetId: undefined,
    });
  });

  it("filter-spatial은 고른 값만 전달하고 모르는 소리나 빈 값은 거절해요", async () => {
    const send = (body: unknown) => POST(makeReq(body), { params: Promise.resolve({ id: guildId }) });
    expect((await send({ action: "filter-spatial", spatial: { enabled: true, sound: "aura" } })).status).toBe(200);
    expect(controlMock.mock.calls[0]?.[3]).toMatchObject({ spatial: { enabled: true, sound: "aura" } });
    expect((await send({ action: "filter-spatial" })).status).toBe(400);
    expect((await send({ action: "filter-spatial", spatial: {} })).status).toBe(400);
    expect((await send({ action: "filter-spatial", spatial: { sound: "nope" } })).status).toBe(400);
    expect(controlMock).toHaveBeenCalledOnce();
  });

  it("filter-eq는 10개의 유한한 숫자 배열만 허용해요", async () => {
    const badRes = await POST(makeReq({ action: "filter-eq", bands: [0, 1] }), {
      params: Promise.resolve({ id: guildId }),
    });
    expect(badRes.status).toBe(400);

    const bands = [0, 1, 2, 3, 4, 0, -1, -2, -3, 0];
    const okRes = await POST(makeReq({ action: "filter-eq", bands }), {
      params: Promise.resolve({ id: guildId }),
    });
    expect(okRes.status).toBe(200);
    expect(controlMock).toHaveBeenCalledWith(
      guildId,
      "user-1",
      "filter-eq",
      expect.objectContaining({ bands }),
    );
  });

  it("filter-preset-builtin은 1~32자 presetId를 요구해요", async () => {
    const badRes = await POST(
      makeReq({ action: "filter-preset-builtin", presetId: "a".repeat(33) }),
      { params: Promise.resolve({ id: guildId }) },
    );
    expect(badRes.status).toBe(400);

    const okRes = await POST(
      makeReq({ action: "filter-preset-builtin", presetId: "bass" }),
      { params: Promise.resolve({ id: guildId }) },
    );
    expect(okRes.status).toBe(200);
    expect(controlMock).toHaveBeenCalledWith(
      guildId,
      "user-1",
      "filter-preset-builtin",
      expect.objectContaining({ presetId: "bass" }),
    );
  });

  it("filter-preset-user는 UUID presetId만 허용해요", async () => {
    const badRes = await POST(
      makeReq({ action: "filter-preset-user", presetId: "bass" }),
      { params: Promise.resolve({ id: guildId }) },
    );
    expect(badRes.status).toBe(400);

    const okRes = await POST(
      makeReq({ action: "filter-preset-user", presetId: validUuid }),
      { params: Promise.resolve({ id: guildId }) },
    );
    expect(okRes.status).toBe(200);
    expect(controlMock).toHaveBeenCalledWith(
      guildId,
      "user-1",
      "filter-preset-user",
      expect.objectContaining({ presetId: validUuid }),
    );
  });

  it("filter-reset은 추가 필드 없이 전달해요", async () => {
    const okRes = await POST(makeReq({ action: "filter-reset" }), {
      params: Promise.resolve({ id: guildId }),
    });
    expect(okRes.status).toBe(200);
    expect(controlMock).toHaveBeenCalledWith(
      guildId,
      "user-1",
      "filter-reset",
      expect.objectContaining({
        toggles: undefined,
        bands: undefined,
        presetId: undefined,
      }),
    );
  });
});

describe("player command route: queue actions", () => {
  it("대기열 곡의 uid를 함께 전달해요", async () => {
    const res = await POST(
      makeReq({ action: "queue-move", from: 2, to: 1, uid: "uid-c", toUid: "uid-b" }),
      { params: Promise.resolve({ id: guildId }) },
    );

    expect(res.status).toBe(200);
    expect(controlMock).toHaveBeenCalledWith(
      guildId,
      "user-1",
      "queue-move",
      expect.objectContaining({ from: 2, to: 1, uid: "uid-c", toUid: "uid-b" }),
    );
  });
});
