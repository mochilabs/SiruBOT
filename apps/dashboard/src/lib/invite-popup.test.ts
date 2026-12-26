import { describe, expect, it } from "vitest";

import { INVITE_MESSAGE_TYPE, inviteCompletePath, inviteSignInParams, onboardingPath, parseInviteMessage, popupFeatures, readInvitedGuildId } from "./invite-popup";

const popup = {};
const ctx = { origin: "https://sirubot.test", popup, nonce: "abcdefgh1234" };
const data = { type: INVITE_MESSAGE_TYPE, nonce: "abcdefgh1234", guildId: "123456789012345678", intents: ["music", "bogus"], error: null };

describe("parseInviteMessage", () => {
	it("출처, 팝업, 종류, nonce가 맞는 메시지만 받아요", () => {
		expect(parseInviteMessage({ origin: ctx.origin, source: popup, data }, ctx)).toEqual({ ...data, intents: ["music"] });
		expect(parseInviteMessage({ origin: "https://evil.test", source: popup, data }, ctx)).toBeNull();
		expect(parseInviteMessage({ origin: ctx.origin, source: {}, data }, ctx)).toBeNull();
		expect(parseInviteMessage({ origin: ctx.origin, source: popup, data: { ...data, type: "x" } }, ctx)).toBeNull();
		expect(parseInviteMessage({ origin: ctx.origin, source: popup, data: { ...data, nonce: "other" } }, ctx)).toBeNull();
		expect(parseInviteMessage({ origin: ctx.origin, source: popup, data: null }, ctx)).toBeNull();
	});

	it("잘못된 서버 ID는 null로, 오류는 그대로 넘겨요", () => {
		const message = parseInviteMessage({ origin: ctx.origin, source: popup, data: { ...data, guildId: "12", error: "access_denied" } }, ctx);
		expect(message).toMatchObject({ guildId: null, error: "access_denied" });
	});
});

describe("helpers", () => {
	it("온보딩 경로에 목적을 붙여요", () => {
		expect(onboardingPath("1", ["music", "ai"])).toBe("/servers/1/onboarding?for=music%2Cai");
		expect(onboardingPath("1", [])).toBe("/servers/1/onboarding");
	});

	it("팝업을 현재 창 가운데에 둬요", () => {
		expect(popupFeatures({ screenX: 100, screenY: 0, outerWidth: 1500, outerHeight: 1000 })).toBe("popup,width=500,height=800,left=600,top=100");
	});
});

describe("로그인과 함께 초대", () => {
	it("로그인 스코프에 봇 스코프와 권한을 더해요", () => {
		expect(inviteSignInParams()).toEqual({ scope: "identify guilds bot applications.commands", permissions: "274914929984" });
	});

	it("서버를 정하면 선택을 잠그고, 잘못된 ID는 무시해요", () => {
		expect(inviteSignInParams("123456789012345678")).toMatchObject({ guild_id: "123456789012345678", disable_guild_select: "true" });
		expect(inviteSignInParams("12")).not.toHaveProperty("guild_id");
	});

	it("완료 경로에 목적을 실어요", () => {
		expect(inviteCompletePath([])).toBe("/invite/complete");
		expect(inviteCompletePath(["music", "ai"])).toBe("/invite/complete?for=music%2Cai");
	});

	it("토큰 응답의 guild에서 올바른 서버 ID만 읽어요", () => {
		expect(readInvitedGuildId({ guild: { id: "123456789012345678", name: "x" } })).toBe("123456789012345678");
		expect(readInvitedGuildId({ guild: { id: "nope" } })).toBeNull();
		expect(readInvitedGuildId({ guild: null })).toBeNull();
		expect(readInvitedGuildId({})).toBeNull();
	});
});
