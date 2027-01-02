import { beforeEach, describe, expect, it, vi } from "vitest";

const { forward } = vi.hoisted(() => ({ forward: vi.fn() }));
vi.mock("@/lib/api-guards", () => ({
	authorizeDashboardAdmin: vi.fn(),
	authorizeGuildManage: vi.fn(),
	authorizeGuildMember: vi.fn(),
	authorizeUser: vi.fn(async () => ({ ok: true, userId: "123" })),
	deniedGuildManage: vi.fn(),
	deniedGuildMember: vi.fn(),
	deniedUser: vi.fn(() => new Response(null, { status: 401 })),
}));
vi.mock("@/lib/rate-limit", () => ({
	HEAVY_WRITE_RATE: { limit: 5, windowMs: 60_000 },
	guardRateLimit: vi.fn(async () => null),
	rateKey: vi.fn((key: string) => key),
}));
vi.mock("@/lib/data-api/client", async (original) => ({ ...(await original<object>()), forwardDataApiPost: forward }));

import { authorizeUser } from "@/lib/api-guards";
import { guardRateLimit, HEAVY_WRITE_RATE } from "@/lib/rate-limit";

import { POST } from "./route";

const LIST = "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf";
const RESULT = { playlistId: "p1", playlistName: "목록", created: true, added: 2, duplicates: 0, missing: 0, overLimit: 0 };
const post = (body: object) =>
	POST(new Request("http://localhost", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({}) });

beforeEach(() => {
	vi.clearAllMocks();
	forward.mockResolvedValue({ ok: true, data: { ok: true, result: RESULT } });
});

describe("플레이리스트 가져오기 API", () => {
	it("로그인한 사람의 id와 깨끗한 주소만 data-api로 넘겨요", async () => {
		const res = await post({ link: `https://youtu.be/dQw4w9WgXcQ?list=${LIST}&si=x`, userId: "999" });
		expect(res.status).toBe(400);

		const ok = await post({ link: `https://youtu.be/dQw4w9WgXcQ?list=${LIST}&si=x` });
		expect(await ok.json()).toEqual({ result: RESULT });
		expect(forward).toHaveBeenCalledExactlyOnceWith(
			"/v1/internal/playlists/import",
			{ userId: "123", link: `https://www.youtube.com/playlist?list=${LIST}` },
			{ timeoutMs: 50_000 },
		);
		expect(guardRateLimit).toHaveBeenCalledWith("playlists-import", HEAVY_WRITE_RATE);
	});

	it.each([
		["https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ", "믹스"],
		["https://www.youtube.com/playlist?list=WL", "나만 볼 수 있는"],
		["https://evil.example/playlist", "플레이리스트 주소가 아니에요"],
		["", "플레이리스트 주소가 아니에요"],
	])("가져올 수 없는 주소는 이유를 주고 봇까지 보내지 않아요: %s", async (link, message) => {
		const res = await post({ link });
		expect(res.status).toBe(400);
		expect((await res.json()).error).toContain(message);
		expect(forward).not.toHaveBeenCalled();
	});

	it("봇이 준 이유는 그대로, 한국어가 아닌 오류는 일반 문구로 보여줘요", async () => {
		const link = `https://www.youtube.com/playlist?list=${LIST}`;
		forward.mockResolvedValueOnce({ ok: false, status: 400, message: "가져올 곡을 찾지 못했어요.", code: "playlist_empty" });
		const empty = await post({ link });
		expect([empty.status, (await empty.json()).error]).toEqual([400, "가져올 곡을 찾지 못했어요."]);
		forward.mockResolvedValueOnce({ ok: false, status: 503, message: "link: Invalid" });
		const down = await post({ link });
		expect([down.status, (await down.json()).error]).toEqual([502, "플레이리스트를 가져오지 못했어요. 잠시 후 다시 시도해 주세요."]);
	});

	it("로그인하지 않으면 거절해요", async () => {
		vi.mocked(authorizeUser).mockResolvedValueOnce({ ok: false, status: 401 } as never);
		expect((await post({ link: `https://www.youtube.com/playlist?list=${LIST}` })).status).toBe(401);
		expect(forward).not.toHaveBeenCalled();
	});
});
