import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ read: vi.fn(), claim: vi.fn(), release: vi.fn(), security: vi.fn(), env: vi.fn() }));
vi.mock("@/lib/verify-session", () => ({ readVerifySession: mocks.read, claimVerifySession: mocks.claim, releaseVerifySession: mocks.release }));
vi.mock("@/lib/data-api/security", () => ({ requestSecurity: mocks.security }));
vi.mock("@/lib/env", () => ({ getTurnstileEnv: mocks.env }));
vi.mock("@/lib/rate-limit", () => ({ guardRateLimit: async () => null, rateKey: (...parts: string[]) => parts.join(":") }));

import { POST } from "./route";

const session = { id: "hash", guildId: "g", userId: "u", usable: true };
const press = (body: unknown = { response: "ok" }, headers: Record<string, string> = { "Content-Type": "application/json" }) =>
	POST(new Request("https://siru.example/api/verify/t", { method: "POST", headers, body: JSON.stringify(body) }), { params: Promise.resolve({ token: "t" }) });
const cloudflare = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(body)));

beforeEach(() => {
	vi.resetAllMocks();
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	mocks.read.mockResolvedValue(session);
	mocks.claim.mockResolvedValue(true);
	mocks.env.mockReturnValue({ siteKey: "site", secretKey: "secret" });
	mocks.security.mockResolvedValue({ ok: true });
	cloudflare({ success: true, action: "verify-member" });
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/verify/[token]", () => {
	it("lets the member in through the bot", async () => {
		expect((await press()).status).toBe(200);
		expect(mocks.security).toHaveBeenCalledWith({ guildId: "g", op: "verified", userId: "u" });
	});

	it.each([
		["a failed check", { success: false, "error-codes": ["invalid-input-response"] }, 403],
		["an answer made for another page", { success: true, action: "login" }, 403],
		["a wrong secret key", { success: false, "error-codes": ["invalid-input-secret"] }, 503],
		["an answer that makes no sense", { hello: 1 }, 503],
	])("gives no role for %s", async (_name, answer, status) => {
		cloudflare(answer);
		expect((await press()).status).toBe(status);
		expect(mocks.claim).not.toHaveBeenCalled();
		expect(mocks.security).not.toHaveBeenCalled();
	});

	it("gives no role when Cloudflare cannot be reached or there are no keys", async () => {
		vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
		expect((await press()).status).toBe(503);
		mocks.env.mockReturnValue(null);
		expect((await press()).status).toBe(503);
		expect(mocks.security).not.toHaveBeenCalled();
	});

	it("refuses a used, old or unknown link, and the second of two presses", async () => {
		mocks.read.mockResolvedValueOnce({ ...session, usable: false }).mockResolvedValueOnce(null);
		expect([(await press()).status, (await press()).status]).toEqual([410, 410]);
		mocks.claim.mockResolvedValue(false);
		expect((await press()).status).toBe(410);
		expect(mocks.security).not.toHaveBeenCalled();
	});

	it("keeps the link usable when the bot could not give the role", async () => {
		mocks.security.mockResolvedValue({ ok: false, error: "역할을 주지 못했어요.", httpStatus: 502 });
		const res = await press();
		expect([res.status, await res.json()]).toEqual([502, { error: "역할을 주지 못했어요." }]);
		expect(mocks.release).toHaveBeenCalledWith("hash");
	});

	it("needs an answer from the check", async () => {
		expect((await press({})).status).toBe(400);
	});

	it("blocks cross-origin requests and non-JSON content types", async () => {
		expect((await press({ response: "ok" }, { "Content-Type": "application/json", Origin: "https://evil.example" })).status).toBe(403);
		expect((await press({ response: "ok" }, { "Content-Type": "text/plain" })).status).toBe(415);
		expect(mocks.read).not.toHaveBeenCalled();
	});
});
