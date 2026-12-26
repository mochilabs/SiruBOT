import { beforeEach, describe, expect, it, vi } from "vitest";

const { lifecycleFindMany } = vi.hoisted(() => ({ lifecycleFindMany: vi.fn() }));

vi.mock("@/lib/db", () => ({ db: { guildLifecycle: { findMany: lifecycleFindMany } } }));

import { findInstalledGuildIds, isGuildInstalled } from "./guild-installed";

beforeEach(() => {
	vi.clearAllMocks();
	lifecycleFindMany.mockResolvedValue([]);
});

describe("findInstalledGuildIds", () => {
	it("빈 목록이면 조회하지 않아요", async () => {
		expect(await findInstalledGuildIds([])).toEqual(new Set());
		expect(lifecycleFindMany).not.toHaveBeenCalled();
	});

	it("나가지 않은 GuildLifecycle 행만 설치된 것으로 봐요", async () => {
		lifecycleFindMany.mockResolvedValue([{ guildId: "1" }]);
		expect(await findInstalledGuildIds(["1", "2"])).toEqual(new Set(["1"]));
		expect(lifecycleFindMany.mock.calls[0]![0].where).toEqual({ guildId: { in: ["1", "2"] }, leftAt: null });
	});

	it("서버 하나도 확인해요", async () => {
		lifecycleFindMany.mockResolvedValue([{ guildId: "1" }]);
		expect(await isGuildInstalled("1")).toBe(true);
		expect(await isGuildInstalled("2")).toBe(false);
	});
});
