// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";

import { withCurrentQuery } from "./use-session-redirect";

describe("withCurrentQuery", () => {
	afterEach(() => window.history.replaceState(null, "", "/"));

	it("같은 경로면 지금 쿼리를 붙여 보던 화면으로 돌아오게 해요", () => {
		window.history.replaceState(null, "", "/servers/1?tab=channels");
		expect(withCurrentQuery("/servers/1")).toBe("/servers/1?tab=channels");
	});

	it("다른 경로거나 쿼리가 이미 있으면 그대로 둬요", () => {
		window.history.replaceState(null, "", "/servers/1?tab=channels");
		expect(withCurrentQuery("/profile")).toBe("/profile");
		expect(withCurrentQuery("/servers/1?tab=music")).toBe("/servers/1?tab=music");
	});
});
