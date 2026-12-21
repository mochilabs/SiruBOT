import { describe, expect, it } from "vitest";

import { INVITE_MESSAGE_TYPE, onboardingPath, parseInviteMessage, popupFeatures } from "./invite-popup";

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
