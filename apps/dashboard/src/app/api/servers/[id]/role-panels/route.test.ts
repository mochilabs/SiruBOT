import { beforeEach, describe, expect, it, vi } from "vitest";

const { guildUpsert, rolePanelCreate, rolePanelFindUnique, rolePanelUpdate, guildAssetFindFirst } = vi.hoisted(() => ({
	guildUpsert: vi.fn(),
	rolePanelCreate: vi.fn(),
	rolePanelFindUnique: vi.fn(),
	rolePanelUpdate: vi.fn(),
	guildAssetFindFirst: vi.fn(),
}));

vi.mock("@/lib/api-guards", () => ({
	authorizeGuildManage: vi.fn().mockResolvedValue({ ok: true, token: "t", userId: "u1" }),
	authorizeDashboardAdmin: vi.fn(),
	authorizeGuildMember: vi.fn(),
	authorizeUser: vi.fn(),
	deniedGuildManage: vi.fn(),
	deniedGuildMember: vi.fn(),
	deniedUser: vi.fn(),
}));
vi.mock("@/lib/guild-installed", () => ({ isGuildInstalled: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/rate-limit")>()),
	guardRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/data-api/client", () => ({ notifyGuildSettingsChanged: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/data-api/panel", () => ({ requestPanelPost: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock("@/lib/data-api/role-panel-validation", () => ({ rejectUnassignableRoles: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/db", () => ({
	db: {
		guild: { upsert: guildUpsert },
		rolePanel: { create: rolePanelCreate, findUnique: rolePanelFindUnique, update: rolePanelUpdate },
		guildAsset: { findFirst: guildAssetFindFirst },
		$transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
			fn({
				rolePanelButton: { findMany: vi.fn().mockResolvedValue([]), deleteMany: vi.fn(), update: vi.fn(), create: vi.fn() },
				rolePanel: { update: rolePanelUpdate },
			}),
		),
	},
}));

import { PUT } from "./[panelId]/route";
import { POST } from "./route";

const GUILD_ID = "100000000000000001";
const OWNED_URL = "https://cdn.siru.life/guild-assets/100000000000000001/a.png";
const OTHER_GUILD_URL = "https://cdn.siru.life/guild-assets/999999999999999999/b.png";

beforeEach(() => {
	vi.clearAllMocks();
	guildUpsert.mockResolvedValue({ id: GUILD_ID });
	rolePanelCreate.mockResolvedValue({ id: "panel-1", guildId: GUILD_ID, buttons: [] });
	rolePanelUpdate.mockResolvedValue({ id: "panel-1", guildId: GUILD_ID, buttons: [] });
	rolePanelFindUnique.mockResolvedValue({
		id: "panel-1",
		guildId: GUILD_ID,
		mode: "button",
		imageUrl: "https://cdn.siru.life/guild-assets/100000000000000001/legacy.png",
		channelId: null,
		messageId: null,
		buttons: [],
	});
});

describe("role-panels guild asset ownership", () => {
	it("rejects creating a role panel with another guild's asset URL", async () => {
		guildAssetFindFirst.mockResolvedValueOnce(null);
		const res = await POST(
			new Request(`http://localhost/api/servers/${GUILD_ID}/role-panels`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "역할", imageUrl: OTHER_GUILD_URL }),
			}),
			{ params: Promise.resolve({ id: GUILD_ID }) },
		);
		expect(res.status).toBe(400);
		expect(guildAssetFindFirst).toHaveBeenCalledWith({
			where: { guildId: GUILD_ID, url: OTHER_GUILD_URL },
			select: { id: true },
		});
		expect(rolePanelCreate).not.toHaveBeenCalled();
	});

	it("allows creating a role panel with an asset owned by the guild", async () => {
		guildAssetFindFirst.mockResolvedValueOnce({ id: "asset-1" });
		const res = await POST(
			new Request(`http://localhost/api/servers/${GUILD_ID}/role-panels`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "역할", imageUrl: OWNED_URL }),
			}),
			{ params: Promise.resolve({ id: GUILD_ID }) },
		);
		expect(res.status).toBe(200);
		expect(rolePanelCreate).toHaveBeenCalledOnce();
	});

	it("rejects updating a role panel to another guild's asset URL", async () => {
		guildAssetFindFirst.mockResolvedValueOnce(null);
		const res = await PUT(
			new Request(`http://localhost/api/servers/${GUILD_ID}/role-panels/panel-1`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ imageUrl: OTHER_GUILD_URL }),
			}),
			{ params: Promise.resolve({ id: GUILD_ID, panelId: "panel-1" }) },
		);
		expect(res.status).toBe(400);
		expect(rolePanelUpdate).not.toHaveBeenCalled();
	});

	it("allows keeping the existing imageUrl on PUT without re-querying", async () => {
		const res = await PUT(
			new Request(`http://localhost/api/servers/${GUILD_ID}/role-panels/panel-1`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "새 이름",
					imageUrl: "https://cdn.siru.life/guild-assets/100000000000000001/legacy.png",
				}),
			}),
			{ params: Promise.resolve({ id: GUILD_ID, panelId: "panel-1" }) },
		);
		expect(res.status).toBe(200);
		expect(guildAssetFindFirst).not.toHaveBeenCalled();
		expect(rolePanelUpdate).toHaveBeenCalledOnce();
	});
});
