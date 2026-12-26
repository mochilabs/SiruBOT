import { describe, expect, it } from "vitest";

import { buildInviteUrl, parseInviteState, prettySourceName } from "./index";

describe("prettySourceName", () => {
	it("youtube-file-cache 캐시 재생을 YouTube로 바꿔요", () => {
		expect(prettySourceName("youtube-file-cache")).toBe("YouTube");
	});

	it("알 수 없는 소스는 원문을 그대로 돌려줘요", () => {
		expect(prettySourceName("deezer")).toBe("deezer");
	});
});

describe("buildInviteUrl / parseInviteState", () => {
	it("state를 만들고 다시 읽어요", () => {
		const url = new URL(buildInviteUrl({ intents: ["music", "ai"], guildId: "123456789012345678" }));
		expect(url.searchParams.get("response_type")).toBe("code");
		expect(url.searchParams.get("redirect_uri")).toMatch(/\/invite\/redirect$/);
		expect(url.searchParams.get("guild_id")).toBe("123456789012345678");
		expect(url.searchParams.get("disable_guild_select")).toBe("true");
		const parsed = parseInviteState(url.searchParams.get("state"));
		expect(parsed?.intents).toEqual(["music", "ai"]);
		expect(parsed?.nonce).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it("서버를 고르는 초대는 guild_id를 붙이지 않아요", () => {
		expect(new URL(buildInviteUrl()).searchParams.has("guild_id")).toBe(false);
	});

	it("모르는 목적은 버리고 깨진 state는 null이에요", () => {
		expect(parseInviteState("abcdefgh12.ai,nope,music")).toEqual({ nonce: "abcdefgh12", intents: ["music", "ai"] });
		expect(parseInviteState("abcdefgh12")).toEqual({ nonce: "abcdefgh12", intents: [] });
		expect(parseInviteState("x.music")).toBeNull();
		expect(parseInviteState("")).toBeNull();
		expect(parseInviteState(null)).toBeNull();
	});
});
