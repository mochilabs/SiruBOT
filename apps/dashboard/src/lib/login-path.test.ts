import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { sanitizeCallbackUrl } from "@/app/login/sanitize-callback-url";

import { loginPath } from "./login-path";

const SRC = join(import.meta.dirname, "..");

describe("loginPath", () => {
	it("keeps the query of the page to return to", () => {
		const url = new URL(loginPath("/servers/1?tab=ai&from=onboarding"), "https://siru.life");
		expect(url.pathname).toBe("/login");
		expect(sanitizeCallbackUrl(url.searchParams.get("callbackUrl") ?? undefined, null, "https://siru.life")).toBe("/servers/1?tab=ai&from=onboarding");
	});

	it("is the only way pages send people to log in", () => {
		const offenders = readdirSync(SRC, { recursive: true, encoding: "utf8" })
			.filter((file) => /\.tsx?$/.test(file) && !file.includes("login-path"))
			.filter((file) => readFileSync(join(SRC, file), "utf8").includes("/api/auth/signin"));
		expect(offenders).toEqual([]);
	});
});
