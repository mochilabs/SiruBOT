import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const HELPER = join(SRC, "lib", "breakpoints.ts");

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return walk(path);
		const isSource = /\.(ts|tsx)$/.test(name) && !name.includes(".test.");
		return isSource && path !== HELPER ? [path] : [];
	});
}

const FILES = walk(SRC).map((path) => [relative(SRC, path), readFileSync(path, "utf8")] as const);
const MEDIA_QUERY_CALL = /useMediaQuery\(([^)]*(?:\([^)]*\)[^)]*)*)\)/g;
const RAW_WIDTH = /(?:min|max)-width:\s*\d+(?:\.\d+)?px/;

describe("breakpoints come from lib/breakpoints", () => {
	it.each(FILES)("%s passes no raw px width to useMediaQuery", (_, source) => {
		for (const call of source.matchAll(MEDIA_QUERY_CALL)) {
			expect(call[1]).not.toMatch(RAW_WIDTH);
		}
	});
});
