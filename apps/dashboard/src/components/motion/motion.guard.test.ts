import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { M3_SPRING } from "./tokens";

// Guardrail for the Material Design 3 Expressive motion system across apps/dashboard.
const SRC = join(__dirname, "../..");

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return walk(path);
		return (name.endsWith(".tsx") || name.endsWith(".ts")) && !name.includes(".test.") ? [path] : [];
	});
}

const FILES = walk(SRC).map((path) => [relative(SRC, path), readFileSync(path, "utf8")] as const);

function dampingRatio(spring: { stiffness: number; damping: number; mass?: number }): number {
	return spring.damping / (2 * Math.sqrt(spring.stiffness * (spring.mass ?? 1)));
}

describe("M3 motion physics invariants", () => {
	it("keeps effects springs critically damped (zero overshoot)", () => {
		for (const scheme of [M3_SPRING.expressive, M3_SPRING.standard]) {
			for (const spring of [scheme.fastEffects, scheme.defaultEffects, scheme.slowEffects]) {
				expect(dampingRatio(spring)).toBeCloseTo(1.0, 2);
			}
		}
	});

	it("keeps expressive spatial springs underdamped and livelier than standard", () => {
		expect(dampingRatio(M3_SPRING.expressive.fastSpatial)).toBeCloseTo(0.6, 2);
		expect(dampingRatio(M3_SPRING.expressive.defaultSpatial)).toBeCloseTo(0.8, 2);
		expect(dampingRatio(M3_SPRING.expressive.slowSpatial)).toBeCloseTo(0.8, 2);
		expect(dampingRatio(M3_SPRING.standard.fastSpatial)).toBeCloseTo(0.9, 2);
		expect(dampingRatio(M3_SPRING.standard.defaultSpatial)).toBeCloseTo(0.9, 2);
		expect(dampingRatio(M3_SPRING.standard.slowSpatial)).toBeCloseTo(0.9, 2);
	});
});

describe("dashboard motion token hygiene", () => {
	it.each(FILES)("%s avoids transition-all, numeric durations, and legacy animate-in/out", (_, source) => {
		expect(source).not.toMatch(/\btransition-all\b/);
		expect(source).not.toMatch(/\bduration-\d+\b/);
		expect(source).not.toMatch(/\banimate-(in|out)\b/);
	});

	it.each(FILES.filter(([rel]) => rel !== "components/motion/tokens.ts"))(
		"%s uses M3_SPRING tokens instead of inline spring literals",
		(_, source) => {
			expect(source).not.toMatch(/type:\s*["']spring["']/);
		},
	);
});
