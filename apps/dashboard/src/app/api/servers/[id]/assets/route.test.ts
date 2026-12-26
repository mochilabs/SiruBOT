import { beforeEach, describe, expect, it, vi } from "vitest";

const { aggregate, txAggregate, create, putAssetObject, deleteAssetObject, db } = vi.hoisted(() => {
  const aggregate = vi.fn();
  const txAggregate = vi.fn();
  const create = vi.fn(async (args: { data: Record<string, unknown> }) => ({ id: "a1", createdAt: new Date(0), ...args.data }));
  const tx = { $executeRaw: vi.fn(async () => 1), guildAsset: { aggregate: txAggregate, create } };
  const db = {
    guild: { upsert: vi.fn(async () => ({})) },
    guildAsset: { aggregate },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return {
    aggregate, txAggregate, create, db,
    putAssetObject: vi.fn(async (key: string) => ({ bucket: "assets", key, url: `https://cdn/${key}` })),
    deleteAssetObject: vi.fn(async () => undefined),
  };
});
vi.mock("@/lib/guild-installed", () => ({ isGuildInstalled: async () => true }));
vi.mock("@/lib/api-guards", () => ({
  authorizeDashboardAdmin: vi.fn(),
  authorizeGuildManage: vi.fn(async () => ({ ok: true, userId: "user", accessToken: "token" })),
  authorizeGuildMember: vi.fn(),
  authorizeUser: vi.fn(),
  deniedGuildManage: vi.fn(), deniedGuildMember: vi.fn(), deniedUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  READ_RATE: { limit: 30, windowMs: 60_000 }, UPLOAD_RATE: { limit: 10, windowMs: 60_000 },
  guardRateLimit: vi.fn(async () => null), rateKey: vi.fn((key: string) => key),
}));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/storage", () => ({ putAssetObject, deleteAssetObject }));

import { POST } from "./route";

const guildId = "123456789012345678";
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

function upload() {
  const form = new FormData();
  form.append("file", new File([png], "banner.png", { type: "image/png" }));
  return POST(new Request("http://localhost", { method: "POST", body: form }), { params: Promise.resolve({ id: guildId }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  aggregate.mockResolvedValue({ _count: 0, _sum: { sizeBytes: 0 } });
  txAggregate.mockResolvedValue({ _count: 0, _sum: { sizeBytes: 0 } });
});

describe("서버 이미지 업로드 API", () => {
  it("상한 안이면 저장하고 201을 줘요", async () => {
    const res = await upload();
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledOnce();
  });

  it("업로드 전 확인에서 상한이면 올리지 않아요", async () => {
    aggregate.mockResolvedValue({ _count: 200, _sum: { sizeBytes: 0 } });
    const res = await upload();
    expect(res.status).toBe(400);
    expect(putAssetObject).not.toHaveBeenCalled();
  });

  it("동시에 올라와 잠금 안의 재확인에서 상한이면 올린 파일을 지우고 400을 줘요", async () => {
    txAggregate.mockResolvedValue({ _count: 200, _sum: { sizeBytes: 0 } });
    const res = await upload();
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(deleteAssetObject).toHaveBeenCalledWith("guild-assets", expect.any(String));
  });
});
