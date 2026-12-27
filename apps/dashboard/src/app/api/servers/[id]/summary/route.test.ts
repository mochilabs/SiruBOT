import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeGuildManage, deniedGuildManage, guardRateLimit, buildServerSummary } = vi.hoisted(() => ({
	authorizeGuildManage: vi.fn(),
	deniedGuildManage: vi.fn((authz: { status: 401 | 403 | 502 }) =>
		NextResponse.json({ error: `denied:${authz.status}` }, { status: authz.status }),
	),
	guardRateLimit: vi.fn(),
	buildServerSummary: vi.fn(),
}));

vi.mock("@/lib/api-guards", () => ({
	authorizeDashboardAdmin: vi.fn(),
	authorizeGuildManage,
	authorizeGuildMember: vi.fn(),
	authorizeUser: vi.fn(),
	deniedGuildManage,
	deniedGuildMember: vi.fn(),
	deniedUser: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
	READ_RATE: { limit: 30, windowMs: 60_000 },
	guardRateLimit,
	rateKey: (...parts: (string | null | undefined)[]) => parts.map((part) => part ?? "-").join(":"),
}));

vi.mock("@/lib/server-summary", () => ({
	buildServerSummary,
}));

import { READ_RATE } from "@/lib/rate-limit";
import { type ServerSummary, serverSummarySchema } from "@/lib/server-summary-schema";

import { GET } from "./route";

const GUILD_ID = "123456789012345678";
const params = { params: Promise.resolve({ id: GUILD_ID }) };

const SAMPLE_SUMMARY: ServerSummary = {
	disabledModules: ["fun"],
	features: {
		channels: { panelChannelId: "223456789012345671", voiceChannelId: null, hasDjRole: true },
		social: { total: 2, needsAttention: 1 },
		profile: { themePreset: "pink" },
		assets: { count: 3 },
		music: { volume: 10, repeat: "off", related: false },
		welcome: { enabled: false, channelId: null, useImage: true },
		goodbye: { enabled: false, channelId: null, useImage: true },
		birthday: { enabled: false, channelId: null, sendTime: "09:00" },
		rolePanels: { count: 1 },
		ticket: { enabled: true, panelChannelId: "223456789012345672", posted: true, openCount: 2 },
		starboard: { channelId: null, emoji: "⭐", threshold: 3 },
		security: { spam: false, invites: false, trap: false, verify: false },
		jtc: { enabled: false, markerChannelId: null },
		counting: { enabled: false, channelId: null },
		customCommands: { count: 0 },
		scheduledMessages: { active: 0 },
		giveaways: { running: 0 },
		ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
		emojiEnlarge: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
		quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
		commandChannels: { music: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 }, other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 } },
		embedFix: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 0 },
		flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
	},
};

beforeEach(() => {
	vi.clearAllMocks();
	authorizeGuildManage.mockResolvedValue({ ok: true, userId: "user-1", token: "token-1" });
	guardRateLimit.mockResolvedValue(null);
	buildServerSummary.mockResolvedValue(SAMPLE_SUMMARY);
});

describe("서버 상태 요약 API", () => {
	it.each([401, 403, 502] as const)("권한 확인이 %i로 거절되면 그대로 돌려주고 요약을 읽지 않아요", async (status) => {
		authorizeGuildManage.mockResolvedValueOnce({ ok: false, status });

		const res = await GET(new Request("http://localhost/api/servers/123456789012345678/summary"), params);

		expect(res.status).toBe(status);
		expect(deniedGuildManage).toHaveBeenCalledWith({ ok: false, status });
		expect(guardRateLimit).not.toHaveBeenCalled();
		expect(buildServerSummary).not.toHaveBeenCalled();
	});

	it("레이트리밋에 걸리면 429를 돌려주고 요약을 읽지 않아요", async () => {
		guardRateLimit.mockResolvedValueOnce(NextResponse.json({ error: "요청이 너무 많아요." }, { status: 429 }));

		const res = await GET(new Request("http://localhost/api/servers/123456789012345678/summary"), params);

		expect(res.status).toBe(429);
		expect(guardRateLimit).toHaveBeenCalledWith(`summary-get:user-1:${GUILD_ID}`, READ_RATE);
		expect(buildServerSummary).not.toHaveBeenCalled();
	});

	it("권한과 레이트리밋을 통과하면 no-store로 스키마에 맞는 요약을 내려줘요", async () => {
		const res = await GET(new Request("http://localhost/api/servers/123456789012345678/summary"), params);
		const body = await res.json();

		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("no-store");
		expect(guardRateLimit).toHaveBeenCalledWith(`summary-get:user-1:${GUILD_ID}`, READ_RATE);
		expect(buildServerSummary).toHaveBeenCalledWith(GUILD_ID);
		expect(serverSummarySchema.safeParse(body).success).toBe(true);
		expect(body).toEqual(SAMPLE_SUMMARY);
	});
});
