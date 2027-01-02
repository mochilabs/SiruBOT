import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	authorizeUser: vi.fn(),
	resolveUserGuildIds: vi.fn(),
	fetchActive: vi.fn(),
	fetchVoice: vi.fn(),
}));

vi.mock("@/lib/api-guards", () => ({ authorizeUser: mocks.authorizeUser, deniedUser: () => Response.json({}, { status: 401 }) }));
vi.mock("@/lib/rate-limit", () => ({ READ_RATE: {}, guardRateLimit: async () => null, rateKey: (...parts: string[]) => parts.join(":") }));
vi.mock("@/lib/guild-permissions", () => ({ resolveUserGuildIds: mocks.resolveUserGuildIds }));
vi.mock("@/lib/guild-installed", () => ({ isGuildInstalled: vi.fn() }));
vi.mock("@/lib/session-token", () => ({ getSessionAccessToken: async () => "token" }));
vi.mock("@/lib/sentry", () => ({ reportRouteError: vi.fn() }));
vi.mock("@/lib/data-api/player-web", () => ({ fetchActivePlayerGuilds: mocks.fetchActive, fetchPlayerVoiceContext: mocks.fetchVoice }));

import { GET } from "./route";

const get = async () => {
	const res = await GET(new Request("http://localhost/api/me/active-player?guildIds=999"), { params: Promise.resolve({}) });
	return { status: res.status, body: await res.json() };
};
const voice = (over: object) => ({ voice: { inVoice: true, voiceChannelName: "라운지", canControl: true, canPlay: true, ...over } });

beforeEach(() => {
	vi.resetAllMocks();
	mocks.authorizeUser.mockResolvedValue({ ok: true, userId: "u1" });
	mocks.resolveUserGuildIds.mockResolvedValue(["1", "2", "3", "4", "5", "6", "7"]);
});

describe("GET /api/me/active-player", () => {
	it("asks data-api about the session's guilds only and picks the shared voice channel", async () => {
		mocks.fetchActive.mockResolvedValue(["1", "2", "3"]);
		mocks.fetchVoice.mockImplementation(async (guildId: string) =>
			voice(guildId === "1" ? { sharesBotVoice: false } : guildId === "2" ? {} : { sharesBotVoice: true }),
		);
		const { body } = await get();
		expect(mocks.fetchActive).toHaveBeenCalledWith(["1", "2", "3", "4", "5", "6", "7"]);
		expect(body).toEqual({ guildId: "3", leftGuildIds: ["1"] });
	});

	it("checks at most five playing guilds", async () => {
		mocks.fetchActive.mockResolvedValue(["1", "2", "3", "4", "5", "6", "7"]);
		mocks.fetchVoice.mockResolvedValue(voice({ inVoice: false }));
		const { body } = await get();
		expect(mocks.fetchVoice).toHaveBeenCalledTimes(5);
		expect(body.guildId).toBeNull();
	});

	it("reports a failed lookup instead of an empty answer", async () => {
		mocks.fetchActive.mockResolvedValue(null);
		expect((await get()).status).toBe(502);
	});
});
