import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Mobile inset must be identical on every page: Container owns the outer padding, the Card padding
// variant owns the inner one. Per-page overrides are what made pages drift apart.
const SRC = join(__dirname, "..");

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return walk(path);
		return name.endsWith(".tsx") && !name.includes(".test.") ? [path] : [];
	});
}

const FILES = walk(SRC).map((path) => [relative(SRC, path), readFileSync(path, "utf8")] as const);
const CARD_TAGS = /<Card\b[^>]*>/g;

describe("one mobile inset across pages", () => {
	it.each(FILES)("%s does not override Container padding", (_, source) => {
		expect(source).not.toMatch(/<Container\s+className=/);
	});

	it.each(FILES)("%s does not drop or re-pad cards on mobile", (_, source) => {
		const tags = source.match(CARD_TAGS) ?? [];
		for (const tag of tags) {
			expect(tag).not.toMatch(/max-(sm|md):(bg-transparent|shadow-none|p-|px-|py-)/);
		}
	});
});
