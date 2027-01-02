import { describe, expect, it } from "vitest";

import { isSafeRelativePath, sanitizeCallbackUrl } from "./sanitize-callback-url";

describe("isSafeRelativePath", () => {
	it("허용되는 상대 경로만 통과시켜요", () => {
		expect(isSafeRelativePath("/servers")).toBe(true);
		expect(isSafeRelativePath("/servers/123?tab=music#top")).toBe(true);
		expect(isSafeRelativePath("//evil.com")).toBe(false);
		expect(isSafeRelativePath("/\\evil.com")).toBe(false);
		expect(isSafeRelativePath("/servers\n")).toBe(false);
		expect(isSafeRelativePath("https://siru.life")).toBe(false);
	});
});

describe("sanitizeCallbackUrl", () => {
	it("프로토콜 상대 경로나 역슬래시를 포함한 동일 호스트 URL의 오픈 리다이렉트를 막아요", () => {
		expect(sanitizeCallbackUrl("https://siru.life//evil.com", "siru.life", "https://siru.life")).toBe("/servers");
		expect(sanitizeCallbackUrl("https://siru.life/\\evil.com", "siru.life", "https://siru.life")).toBe("/servers");
		expect(sanitizeCallbackUrl("//evil.com", "siru.life", "https://siru.life")).toBe("/servers");
		expect(sanitizeCallbackUrl("/\\evil.com", "siru.life", "https://siru.life")).toBe("/servers");
	});

	it("http/https 외의 프로토콜을 거부해요", () => {
		expect(sanitizeCallbackUrl("javascript:alert(1)", "siru.life", "https://siru.life")).toBe("/servers");
		expect(sanitizeCallbackUrl("data:text/html,<script>", "siru.life", "https://siru.life")).toBe("/servers");
	});

	it("NEXT_PUBLIC_APP_URL이 설정되면 신뢰할 수 없는 x-forwarded-host보다 우선해요", () => {
		expect(sanitizeCallbackUrl("https://evil.com/servers", "evil.com", "https://siru.life")).toBe("/servers");
		expect(sanitizeCallbackUrl("https://siru.life/playlists?sort=asc#list", "evil.com", "https://siru.life")).toBe(
			"/playlists?sort=asc#list",
		);
	});

	it("NEXT_PUBLIC_APP_URL이 없을 때만 요청 호스트를 폴백으로 써요", () => {
		expect(sanitizeCallbackUrl("https://localhost:3000/servers/1?tab=ai", "localhost:3000", undefined)).toBe(
			"/servers/1?tab=ai",
		);
		expect(sanitizeCallbackUrl("https://evil.com/servers", "localhost:3000", undefined)).toBe("/servers");
	});

	it("안전한 상대 경로와 빈 값을 올바르게 처리해요", () => {
		expect(sanitizeCallbackUrl(undefined, "siru.life", "https://siru.life")).toBe("/servers");
		expect(sanitizeCallbackUrl("/playlists", "siru.life", "https://siru.life")).toBe("/playlists");
	});
});
