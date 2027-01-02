import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, update } = vi.hoisted(() => ({
	findUnique: vi.fn(),
	update: vi.fn(),
}));

vi.mock("@/lib/api-guards", () => ({
	authorizeDashboardAdmin: vi.fn().mockResolvedValue({ ok: true, userId: "admin-1" }),
	authorizeGuildManage: vi.fn(),
	authorizeGuildMember: vi.fn(),
	authorizeUser: vi.fn(),
	deniedGuildManage: vi.fn(),
	deniedGuildMember: vi.fn(),
	deniedUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/rate-limit")>()),
	guardRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/db", () => ({
	db: {
		socialSubscription: { findUnique, update },
	},
}));

import { PATCH } from "./route";

const SUB_ID = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ subId: SUB_ID }) };

function patch(body: unknown) {
	return PATCH(
		new Request(`http://localhost/api/admin/social/${SUB_ID}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
		params,
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	findUnique.mockResolvedValue({ id: SUB_ID, guildId: "guild-1" });
	update.mockResolvedValue({
		id: SUB_ID,
		guildId: "guild-1",
		platform: "youtube",
		sourcePlatformId: "chan-1",
		sourceName: "채널",
		targetChannelId: "123456789012345678",
		messageTemplate: "{title}",
		webhookName: "시루 알림",
		webhookAvatarUrl: null,
		showThumbnail: true,
		status: "active",
		createdAt: new Date("2027-01-01T00:00:00Z"),
		updatedAt: new Date("2027-01-01T00:00:00Z"),
	});
});

describe("PATCH /api/admin/social/[subId]", () => {
	it("rejects forbidden template mentions/variables via socialTemplateIssue", async () => {
		expect((await patch({ messageTemplate: "@everyone 새 영상" })).status).toBe(400);
		expect((await patch({ messageTemplate: "{unknownVar}" })).status).toBe(400);
		expect(update).not.toHaveBeenCalled();
	});

	it("rejects forbidden webhook names via socialWebhookNameSchema", async () => {
		expect((await patch({ webhookName: "Discord 봇" })).status).toBe(400);
		expect((await patch({ webhookName: "clyde" })).status).toBe(400);
		expect(update).not.toHaveBeenCalled();
	});

	it("updates valid template and webhookName", async () => {
		const res = await patch({ messageTemplate: "{author} - {title}", webhookName: "  시루 알림  " });
		expect(res.status).toBe(200);
		expect(update).toHaveBeenCalledWith(
			expect.objectContaining({
				data: { messageTemplate: "{author} - {title}", webhookName: "시루 알림" },
			}),
		);
	});
});
