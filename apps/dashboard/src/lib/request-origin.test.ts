import { afterEach, describe, expect, it, vi } from "vitest";

import { verifySameOrigin } from "./request-origin";

afterEach(() => {
	vi.unstubAllEnvs();
});

function makeRequest(method: string, headers: Record<string, string> = {}, url = "https://siru.example/api/test"): Request {
	return new Request(url, { method, headers });
}

describe("verifySameOrigin", () => {
	it("allows safe methods regardless of Origin or Sec-Fetch-Site", () => {
		expect(verifySameOrigin(makeRequest("GET", { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" }))).toBeNull();
		expect(verifySameOrigin(makeRequest("HEAD", { Origin: "https://evil.example" }))).toBeNull();
	});

	it("allows same-origin mutations matching host or request URL", () => {
		expect(
			verifySameOrigin(
				makeRequest("POST", { Host: "siru.example", Origin: "https://siru.example", "Sec-Fetch-Site": "same-origin" }),
			),
		).toBeNull();
	});

	it("allows origins matching NEXT_PUBLIC_APP_URL behind reverse proxy", () => {
		vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://dash.siru.example");
		expect(
			verifySameOrigin(
				makeRequest(
					"PATCH",
					{ Host: "internal:3000", Origin: "https://dash.siru.example", "Sec-Fetch-Site": "same-origin" },
					"http://internal:3000/api/test",
				),
			),
		).toBeNull();
	});

	it("treats a Host with the default port as the same origin", () => {
		expect(
			verifySameOrigin(
				makeRequest("PUT", { "X-Forwarded-Host": "siru.example:443", "X-Forwarded-Proto": "https", Origin: "https://siru.example" }),
			),
		).toBeNull();
	});

	it("rejects cross-site and same-site Sec-Fetch-Site on mutating requests", async () => {
		for (const site of ["cross-site", "same-site", "none"]) {
			const res = verifySameOrigin(makeRequest("POST", { Origin: "https://siru.example", "Sec-Fetch-Site": site }));
			expect(res?.status).toBe(403);
		}
	});

	it("rejects mismatched, null, or malformed Origin headers", () => {
		expect(verifySameOrigin(makeRequest("POST", { Origin: "https://evil.example" }))?.status).toBe(403);
		expect(verifySameOrigin(makeRequest("PUT", { Origin: "https://sub.siru.example" }))?.status).toBe(403);
		expect(verifySameOrigin(makeRequest("DELETE", { Origin: "null" }))?.status).toBe(403);
		expect(verifySameOrigin(makeRequest("PATCH", { Origin: "not-a-url" }))?.status).toBe(403);
	});

	it("rejects mismatched Referer when Origin is absent", () => {
		expect(verifySameOrigin(makeRequest("POST", { Referer: "https://evil.example/form" }))?.status).toBe(403);
		expect(verifySameOrigin(makeRequest("POST", { Referer: "https://siru.example/servers/1" }))).toBeNull();
	});

	it("allows server/test requests with no Origin, Sec-Fetch-Site, or Referer", () => {
		expect(verifySameOrigin(makeRequest("POST"))).toBeNull();
	});
});
