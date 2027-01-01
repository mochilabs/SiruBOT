import { beforeEach, describe, expect, it, vi } from "vitest";

interface Row {
  id: string;
  position: number;
}

const { state, db } = vi.hoisted(() => {
  const state: { rows: Row[]; locked: boolean } = { rows: [], locked: false };
  const setPosition = (row: Row, position: number) => {
    // 실제 유니크 인덱스처럼 한 행을 옮길 때마다 겹치는지 확인해요
    if (state.rows.some((other) => other !== row && other.position === position)) throw new Error("duplicate key");
    row.position = position;
  };
  const tx = {
    $executeRaw: vi.fn(async () => { state.locked = true; return 1; }),
    playlistTrack: {
      findFirst: vi.fn(async ({ where }: { where: { position: number } }) => {
        if (!state.locked) throw new Error("read outside the lock");
        return state.rows.find((row) => row.position === where.position) ?? null;
      }),
      count: vi.fn(async () => state.rows.length),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { position: number } }) => {
        setPosition(state.rows.find((row) => row.id === where.id)!, data.position);
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { position: { gte: number; lte?: number } }; data: { position: { increment: number } } }) => {
        const { gte, lte = Infinity } = where.position;
        for (const row of state.rows.filter((entry) => entry.position >= gte && entry.position <= lte)) {
          setPosition(row, row.position + data.position.increment);
        }
      }),
    },
  };
  const db = {
    playlist: { findFirst: vi.fn(async () => ({ id: "pl1" })) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return { state, db };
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

import { POST } from "./route";

const move = (sourceIndex: number, destinationIndex: number) =>
  POST(new Request("http://localhost", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourceIndex, destinationIndex }) }), {
    params: Promise.resolve({ id: "pl1" }),
  });
const order = () => [...state.rows].sort((a, b) => a.position - b.position).map((row) => `${row.id}${row.position}`);

beforeEach(() => {
  state.rows = ["a", "b", "c", "d", "e"].map((id, position) => ({ id, position }));
  state.locked = false;
});

describe("플레이리스트 순서 변경 API", () => {
  it("여러 칸 위로 옮겨도 위치가 겹치지 않아요", async () => {
    expect((await move(3, 0)).status).toBe(200);
    expect(order()).toEqual(["d0", "a1", "b2", "c3", "e4"]);
  });

  it("옮긴 순서를 다시 아래로 옮길 수 있어요", async () => {
    await move(3, 0);
    expect((await move(0, 4)).status).toBe(200);
    expect(order()).toEqual(["a0", "b1", "c2", "e3", "d4"]);
  });

  it("없는 위치나 목록 밖으로는 옮기지 않아요", async () => {
    expect((await move(9, 0)).status).toBe(404);
    expect((await move(0, 5)).status).toBe(400);
    expect(order()).toEqual(["a0", "b1", "c2", "d3", "e4"]);
  });
});
