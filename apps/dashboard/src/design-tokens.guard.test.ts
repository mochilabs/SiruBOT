import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildDesignTokens, GLOBALS_CSS, serializeDesignTokens, TOKENS_JSON } from "../scripts/design-tokens.mjs";

describe("tokens.json", () => {
	it("matches what scripts/design-tokens.mjs builds from globals.css (run `yarn workspace @sirubot/dashboard tokens`)", () => {
		const expected = serializeDesignTokens(buildDesignTokens(readFileSync(GLOBALS_CSS, "utf8")));
		expect(readFileSync(TOKENS_JSON, "utf8")).toBe(expected);
	});

	it("keeps the color tokens DESIGN.md and the components rely on", () => {
		const { color } = buildDesignTokens(readFileSync(GLOBALS_CSS, "utf8"));
		for (const name of ["background", "surface-1", "surface-2", "surface-3", "brand", "primary-control", "primary-text", "accent", "border-strong", "ring"]) {
			expect(color, name).toHaveProperty(name);
		}
	});
});
