import { VERIFY_PAGE_DEFAULTS } from "@sirubot/utils/security";
import { describe, expect, it } from "vitest";

import { readableOn, verifyPictures } from "./verify-card";

describe("readableOn", () => {
	it.each([
		["#6a4fb0", "#ffffff"],
		// White would be 4.4:1 here.
		["#7c5cff", "#1a191b"],
		["#000000", "#ffffff"],
		["#ff85c0", "#1a191b"],
		["#ffffff", "#1a191b"],
	])("%s takes %s", (color, text) => expect(readableOn(color)).toBe(text));
});

describe("verifyPictures", () => {
	const guild = { id: "1", name: "g", icon: null, banner: "b", splash: null };

	it("shows none unless the server chose one", () => {
		expect(verifyPictures(VERIFY_PAGE_DEFAULTS, guild)).toEqual({ banner: null, background: null });
	});

	it("follows the pictures set in Discord, and does without when there are none", () => {
		const page = { ...VERIFY_PAGE_DEFAULTS, imageUrl: "server", backgroundUrl: "server" } as const;
		expect(verifyPictures(page, guild)).toEqual({ banner: "https://cdn.discordapp.com/banners/1/b.webp?size=1024", background: null });
	});
});
