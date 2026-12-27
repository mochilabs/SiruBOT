import { describe, expect, it } from "vitest";

import { readableOn } from "./verify-card";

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
