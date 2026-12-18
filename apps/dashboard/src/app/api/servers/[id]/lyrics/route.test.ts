import { beforeEach, describe, expect, it, vi } from "vitest";

const { forwardDataApiGet } = vi.hoisted(() => ({ forwardDataApiGet: vi.fn() }));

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
	guardRateLimit: vi.fn(async () => null),
	rateKey: vi.fn((key: string) => key),
}));
vi.mock("@/lib/data-api/client", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/data-api/client")>();
	return { ...actual, forwardDataApiGet };
});

import { GET } from "./route";

const guildId = "123456789012345678";

beforeEach(() => {
	vi.clearAllMocks();
});

describe("GET /api/servers/[id]/lyrics", () => {
	it("data-api가 404를 돌려주면 404로 응답해요", async () => {
		forwardDataApiGet.mockResolvedValue({ ok: false, status: 404, message: "lyrics_not_found" });
		const res = await GET(new Request("http://localhost/api/servers/1/lyrics?title=Night"), {
			params: Promise.resolve({ id: guildId }),
		});
		expect(res.status).toBe(404);
		await expect(res.json()).resolves.toEqual({ error: "가사를 찾을 수 없어요." });
	});

	it("data-api 미설정이나 502/503 장애는 404가 아니라 502로 응답해요", async () => {
		for (const status of [502, 503, 500]) {
			forwardDataApiGet.mockResolvedValueOnce({ ok: false, status, message: null });
			const res = await GET(new Request("http://localhost/api/servers/1/lyrics?title=Night"), {
				params: Promise.resolve({ id: guildId }),
			});
			expect(res.status).toBe(502);
		}
	});

	it("가사 응답 형식이 어긋나면 502로 응답해요", async () => {
		forwardDataApiGet.mockResolvedValue({ ok: true, data: { invalid: true } });
		const res = await GET(new Request("http://localhost/api/servers/1/lyrics?title=Night"), {
			params: Promise.resolve({ id: guildId }),
		});
		expect(res.status).toBe(502);
	});
});
