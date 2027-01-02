import { beforeEach, describe, expect, it, vi } from "vitest";

const { upsert, findUnique, notify, forwardGet } = vi.hoisted(() => ({
  upsert: vi.fn(), findUnique: vi.fn(), notify: vi.fn(async () => undefined),
  forwardGet: vi.fn(async (): Promise<unknown> => ({ ok: false, status: 502, message: null })),
}));
vi.mock("@/lib/guild-installed", () => ({ isGuildInstalled: async () => true }));
vi.mock("@/lib/api-guards", () => ({
  authorizeDashboardAdmin: vi.fn(async () => ({ ok: true, userId: "admin" })),
  authorizeGuildManage: vi.fn(async () => ({ ok: true, userId: "user", accessToken: "token" })),
  authorizeGuildMember: vi.fn(), authorizeUser: vi.fn(),
  deniedGuildManage: vi.fn(), deniedGuildMember: vi.fn(), deniedUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  READ_RATE: { limit: 30, windowMs: 60_000 }, WRITE_RATE: { limit: 12, windowMs: 60_000 },
  guardRateLimit: vi.fn(async () => null), rateKey: vi.fn((key: string) => key),
}));
vi.mock("@/lib/db", () => ({ db: {
  guild: { upsert, findUnique }, channelChatHistory: { count: vi.fn(async () => 0) },
  socialSubscription: { count: vi.fn(async () => 0) },
} }));
vi.mock("@/lib/data-api/client", () => ({ notifyGuildSettingsChanged: notify, forwardDataApiGet: forwardGet }));

import { GUILD_SETTINGS_DEFAULTS } from "@/lib/schemas";

import { PATCH } from "../../../admin/guilds/[id]/route";

import { PUT } from "./route";

beforeEach(() => { vi.clearAllMocks(); findUnique.mockResolvedValue(null); });
const guildId = "123456789012345678";

describe.each([{ name: "서버", handler: PUT, method: "PUT" }, { name: "관리자", handler: PATCH, method: "PATCH" }])("$name 자동 믹스 API", ({ handler, method }) => {
  async function update(body: unknown) {
    return handler(new Request("http://localhost", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), {
      params: Promise.resolve({ id: guildId }),
    });
  }
  it("자동 믹스 활성화와 크로스페이드를 한 번에 저장하고 재생 설정을 갱신해요", async () => {
    expect((await update({ automixEnabled: true })).status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ automixEnabled: true, crossfadeEnabled: true }),
      update: expect.objectContaining({ automixEnabled: true, crossfadeEnabled: true }),
    }));
    expect(notify).toHaveBeenCalledWith(guildId, {
      reason: "mixer",
      changedKeys: ["automixEnabled", "crossfadeEnabled"],
    });
  });
  it("크로스페이드를 끄면 자동 믹스도 같은 쓰기에서 꺼요", async () => {
    expect((await update({ crossfadeEnabled: false })).status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ crossfadeEnabled: false, automixEnabled: false }) }));
  });
  it("반복·볼륨 등 음악 재생 설정만 바뀌면 reason=music과 실제 바뀐 키만 전달해요", async () => {
    findUnique.mockResolvedValueOnce({
      id: guildId,
      repeat: "off",
      volume: 100,
      crossfadeEnabled: false,
      automixEnabled: false,
    });
    expect((await update({ repeat: "track", volume: 100, crossfadeEnabled: false })).status).toBe(200);
    expect(notify).toHaveBeenCalledWith(guildId, {
      reason: "music",
      changedKeys: ["repeat"],
    });
  });
  it("패널과 믹서 설정이 함께 바뀌면 changedKeys에 둘 다 담아 전달해요", async () => {
    findUnique.mockResolvedValueOnce({
      id: guildId,
      crossfadeEnabled: false,
      automixEnabled: false,
      panelChannelId: "111111111111111111",
    });
    expect((await update({ crossfadeEnabled: true, panelChannelId: "222222222222222222" })).status).toBe(200);
    expect(notify).toHaveBeenCalledWith(guildId, {
      reason: "mixer",
      changedKeys: ["panelChannelId", "crossfadeEnabled"],
    });
  });
  it("잘못된 범위는 저장 전에 거부해요", async () => {
    expect((await update({ crossfadeMs: 99999 })).status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("음악 패널 채널", () => {
  it("다른 서버의 채널은 저장하지 않아요", async () => {
    forwardGet.mockResolvedValueOnce({ ok: true, data: { channels: [{ id: "111111111111111111" }] } });
    const res = await PUT(new Request("http://localhost", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ panelChannelId: "222222222222222222" }) }), {
      params: Promise.resolve({ id: guildId }),
    });
    expect(res.status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe("채널별 기능 부분 저장", () => {
  it.each(["emojiEnlarge", "quote", "embedFix", "flight", "musicCommands", "commands"])("%s: 새로 허용한 채널은 저장돼 있던 차단 목록에서 빠져요", async (feature) => {
    const channelId = "111111111111111111";
    findUnique.mockResolvedValue({ ...GUILD_SETTINGS_DEFAULTS, id: guildId, [`${feature}Enabled`]: true, [`${feature}EnabledChannelIds`]: [], [`${feature}DisabledChannelIds`]: [channelId] });
    const res = await PUT(
      new Request("http://localhost", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [`${feature}Enabled`]: false, [`${feature}EnabledChannelIds`]: [channelId] }) }),
      { params: Promise.resolve({ id: guildId }) },
    );
    expect(res.status).toBe(200);
    expect(upsert.mock.calls[0]![0].update).toEqual({
      [`${feature}Enabled`]: false,
      [`${feature}EnabledChannelIds`]: [channelId],
      [`${feature}DisabledChannelIds`]: [],
    });
  });
});
