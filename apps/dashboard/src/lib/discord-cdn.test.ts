import { describe, expect, it } from "vitest";

import { discordAvatarUrl, discordGuildIconUrl } from "./discord-cdn";

describe("discordAvatarUrl", () => {
	it("size 없는 Discord CDN 주소에 size=64를 붙여요", () => {
		expect(discordAvatarUrl("https://cdn.discordapp.com/avatars/1/abc.png")).toBe("https://cdn.discordapp.com/avatars/1/abc.png?size=64");
	});

	it("이미 size가 있으면 그대로 둬요", () => {
		const url = "https://cdn.discordapp.com/avatars/1/abc.png?size=256";
		expect(discordAvatarUrl(url)).toBe(url);
	});

	it("다른 호스트나 잘못된 주소는 건드리지 않아요", () => {
		expect(discordAvatarUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
		expect(discordAvatarUrl("not a url")).toBe("not a url");
	});

	it("서버 아이콘 주소는 기존대로예요", () => {
		expect(discordGuildIconUrl("1", "h")).toContain("size=128");
	});
});
