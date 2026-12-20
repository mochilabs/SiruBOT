import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeGuildManage, guardRateLimit, upsert, findUnique, isGuildInstalled, notifyOnboardingIntents } = vi.hoisted(() => ({
	authorizeGuildManage: vi.fn(),
	guardRateLimit: vi.fn(),
	upsert: vi.fn(),
	findUnique: vi.fn(),
	isGuildInstalled: vi.fn(),
	notifyOnboardingIntents: vi.fn(),
}));

vi.mock("@/lib/api-guards", () => ({
	authorizeDashboardAdmin: vi.fn(),
	authorizeGuildManage,
	authorizeGuildMember: vi.fn(),
	authorizeUser: vi.fn(),
	deniedGuildManage: (authz: { status: number }) => NextResponse.json({ error: "denied" }, { status: authz.status }),
	deniedGuildMember: vi.fn(),
	deniedUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
	READ_RATE: { limit: 30, windowMs: 60_000 },
	WRITE_RATE: { limit: 12, windowMs: 60_000 },
	guardRateLimit,
	rateKey: (...parts: (string | null | undefined)[]) => parts.map((part) => part ?? "-").join(":"),
}));
vi.mock("@/lib/db", () => ({ db: { guildLifecycle: { upsert, findUnique } } }));
vi.mock("@/lib/guild-installed", () => ({ isGuildInstalled }));
vi.mock("@/lib/data-api/onboarding", () => ({ notifyOnboardingIntents }));

import { GET, PATCH } from "./route";

const GUILD_ID = "123456789012345678";
const params = { params: Promise.resolve({ id: GUILD_ID }) };
const patch = (body: unknown) =>
	PATCH(new Request("http://localhost/api", { method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }), params);

beforeEach(() => {
	vi.clearAllMocks();
	authorizeGuildManage.mockResolvedValue({ ok: true, userId: "user-1" });
	guardRateLimit.mockResolvedValue(null);
	upsert.mockResolvedValue({});
	notifyOnboardingIntents.mockResolvedValue(true);
	isGuildInstalled.mockResolvedValue(true);
});

describe("onboarding route", () => {
	it("rejects callers without manage permission", async () => {
		authorizeGuildManage.mockResolvedValue({ ok: false, status: 403 });
		expect((await patch({ dismiss: true })).status).toBe(403);
		expect(upsert).not.toHaveBeenCalled();
	});

	it("rejects an empty or unknown body", async () => {
		expect((await patch({})).status).toBe(400);
		expect((await patch({ dismiss: false })).status).toBe(400);
		expect((await patch({ other: 1 })).status).toBe(400);
		expect(upsert).not.toHaveBeenCalled();
	});

	it("saves sanitized intents and notifies data-api", async () => {
		const res = await patch({ intents: ["ai", "bogus", "music"] });
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ intents: ["music", "ai"] });
		const call = upsert.mock.calls[0][0];
		expect(call.create).toMatchObject({ guildId: GUILD_ID, joinCount: 1, intents: ["music", "ai"] });
		expect(call.update.intents).toEqual(["music", "ai"]);
		expect(notifyOnboardingIntents).toHaveBeenCalledWith(GUILD_ID, ["music", "ai"]);
	});

	it("still succeeds when data-api cannot be told", async () => {
		notifyOnboardingIntents.mockResolvedValue(false);
		vi.spyOn(console, "warn").mockImplementation(() => {});
		expect((await patch({ intents: ["music"] })).status).toBe(200);
	});

	it("refuses to write before the bot has joined", async () => {
		isGuildInstalled.mockResolvedValue(false);
		expect((await patch({ intents: ["music"] })).status).toBe(409);
		expect((await patch({ dismiss: true })).status).toBe(409);
		expect(upsert).not.toHaveBeenCalled();
		expect(notifyOnboardingIntents).not.toHaveBeenCalled();
	});

	it("records a dismissal without notifying", async () => {
		expect((await patch({ dismiss: true })).status).toBe(200);
		expect(upsert.mock.calls[0][0].update.checklistDismissedAt).toBeInstanceOf(Date);
		expect(notifyOnboardingIntents).not.toHaveBeenCalled();
	});

	it("reports intents, dismissal and bot presence", async () => {
		findUnique.mockResolvedValue({ intents: ["ai", "nope"], checklistDismissedAt: new Date() });
		isGuildInstalled.mockResolvedValue(true);
		const res = await GET(new Request("http://localhost/api"), params);
		expect(await res.json()).toEqual({ intents: ["ai"], dismissed: true, botPresent: true });
	});

	it("reports defaults when no lifecycle row exists", async () => {
		findUnique.mockResolvedValue(null);
		isGuildInstalled.mockResolvedValue(false);
		const res = await GET(new Request("http://localhost/api"), params);
		expect(await res.json()).toEqual({ intents: [], dismissed: false, botPresent: false });
	});
});
