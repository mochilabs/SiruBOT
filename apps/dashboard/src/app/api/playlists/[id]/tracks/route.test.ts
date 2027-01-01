import { beforeEach, describe, expect, it, vi } from "vitest";

const { calls, tx, db } = vi.hoisted(() => {
  const calls: string[] = [];
  const tx = {
    $executeRaw: vi.fn(async () => { calls.push("lock"); return 1; }),
    playlistTrack: {
      findFirst: vi.fn(async () => null),
      deleteMany: vi.fn(async () => ({ count: 2 })),
      findMany: vi.fn(async () => [{ id: "a", position: 0 }, { id: "c", position: 2 }]),
      update: vi.fn(),
      count: vi.fn(async () => { calls.push("count"); return 0; }),
      aggregate: vi.fn(async () => ({ _max: { position: 4 } })),
      create: vi.fn(async (args: { data: unknown }) => ({ id: "pt", ...(args.data as object) })),
    },
  };
  const db = {
    playlist: { findFirst: vi.fn() },
    playlistTrack: { count: vi.fn(async () => 0) },
    track: { findUnique: vi.fn(async () => ({ id: "t1" })) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return { calls, tx, db };
});
vi.mock("@/lib/api-guards", () => ({
  authorizeDashboardAdmin: vi.fn(),
  authorizeGuildManage: vi.fn(),
  authorizeGuildMember: vi.fn(),
  authorizeUser: vi.fn(async () => ({ ok: true, userId: "user" })),
  deniedGuildManage: vi.fn(), deniedGuildMember: vi.fn(), deniedUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  READ_RATE: { limit: 30, windowMs: 60_000 }, WRITE_RATE: { limit: 12, windowMs: 60_000 },
  guardRateLimit: vi.fn(async () => null), rateKey: vi.fn((key: string) => key),
}));
vi.mock("@/lib/db", () => ({ db }));

import { MAX_TRACKS_PER_PLAYLIST } from "@/lib/playlist-constants";

import { DELETE, POST } from "./route";

const post = () =>
  POST(new Request("http://localhost", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trackId: "t1" }) }), {
    params: Promise.resolve({ id: "pl1" }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  db.playlist.findFirst.mockResolvedValue({ id: "pl1", name: "내 목록", userId: "user" });
});

describe("플레이리스트 곡 추가 API", () => {
  it("잠금을 잡은 뒤 곡 수를 세고 다음 위치에 넣어요", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(calls).toEqual(["lock", "count"]);
    expect(tx.playlistTrack.create).toHaveBeenCalledWith(expect.objectContaining({ data: { playlistId: "pl1", trackId: "t1", position: 5 } }));
  });

  it("잠금 안에서 상한에 닿으면 400을 주고 넣지 않아요", async () => {
    tx.playlistTrack.count.mockImplementationOnce(async () => MAX_TRACKS_PER_PLAYLIST);
    const res = await post();
    expect(res.status).toBe(400);
    expect(tx.playlistTrack.create).not.toHaveBeenCalled();
  });
});

describe("플레이리스트 여러 곡 삭제 API", () => {
  it("고른 곡을 지우고 남은 곡의 순서를 앞으로 당겨요", async () => {
    const res = await DELETE(
      new Request("http://localhost", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playlistTrackIds: ["b", "d"] }) }),
      { params: Promise.resolve({ id: "pl1" }) },
    );
    expect(res.status).toBe(200);
    expect(tx.playlistTrack.deleteMany).toHaveBeenCalledWith({ where: { playlistId: "pl1", id: { in: ["b", "d"] } } });
    expect(tx.playlistTrack.update.mock.calls).toEqual([[{ where: { id: "c" }, data: { position: 1 } }]]);
  });
});
