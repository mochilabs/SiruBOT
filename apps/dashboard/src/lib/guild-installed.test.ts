import { beforeEach, describe, expect, it, vi } from "vitest";

const { lifecycleFindMany, guildFindMany } = vi.hoisted(() => ({
	lifecycleFindMany: vi.fn(),
	guildFindMany: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
	db: { guildLifecycle: { findMany: lifecycleFindMany }, guild: { findMany: guildFindMany } },
}));

import { findInstalledGuildIds, isGuildInstalled } from "./guild-installed";

beforeEach(() => {
	vi.clearAllMocks();
	lifecycleFindMany.mockResolvedValue([]);
	guildFindMany.mockResolvedValue([]);
});

describe("findInstalledGuildIds", () => {
	it("skips the queries for an empty list", async () => {
		expect(await findInstalledGuildIds([])).toEqual(new Set());
		expect(lifecycleFindMany).not.toHaveBeenCalled();
	});

	it("counts a lifecycle row without leftAt as installed even before the Guild row exists", async () => {
		lifecycleFindMany.mockResolvedValue([{ guildId: "1", leftAt: null }]);
		expect(await findInstalledGuildIds(["1"])).toEqual(new Set(["1"]));
	});

	it("treats a guild the bot left as not installed although its Guild row remains", async () => {
		lifecycleFindMany.mockResolvedValue([{ guildId: "1", leftAt: new Date() }]);
		guildFindMany.mockResolvedValue([{ id: "1" }]);
		expect(await findInstalledGuildIds(["1"])).toEqual(new Set());
	});

	it("falls back to the Guild row when there is no lifecycle row", async () => {
		guildFindMany.mockResolvedValue([{ id: "2" }]);
		expect(await findInstalledGuildIds(["1", "2"])).toEqual(new Set(["2"]));
	});

	it("answers a single id", async () => {
		lifecycleFindMany.mockResolvedValue([{ guildId: "1", leftAt: null }]);
		expect(await isGuildInstalled("1")).toBe(true);
		expect(await isGuildInstalled("2")).toBe(false);
	});
});
