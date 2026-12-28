import { beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "aB3-_".repeat(8) + "xyz";
const sentry = vi.hoisted(() => ({ init: vi.fn(), replayIntegration: vi.fn(() => ({ name: "Replay" })), getReplay: vi.fn(), captureRouterTransitionStart: vi.fn() }));
vi.mock("@sentry/nextjs", () => sentry);
vi.mock("@sirubot/utils/sentry", async () => ({ scrubSecrets: (await import("@sirubot/utils/verifyLink")).maskVerifyLinks }));

async function load(pathname: string) {
	vi.stubGlobal("window", { location: { pathname, href: `https://siru.example${pathname}` } });
	return import("./instrumentation-client");
}
const options = () => sentry.init.mock.calls.at(-1)![0];

beforeEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
});

describe("session replay", () => {
	it("records other pages but not the verification page", async () => {
		await load("/servers");
		expect(options().integrations).toHaveLength(1);
		vi.resetModules();
		await load(`/verify/${TOKEN}`);
		expect(options().integrations).toEqual([]);
	});

	it("drops the recording on the way into the verification page, and only there", async () => {
		const stop = vi.fn(async () => undefined);
		sentry.getReplay.mockReturnValue({ stop });
		const { onRouterTransitionStart } = await load("/servers");
		onRouterTransitionStart("/servers/1", "push");
		expect(stop).not.toHaveBeenCalled();
		onRouterTransitionStart(`/verify/${TOKEN}`, "push");
		expect(stop).toHaveBeenCalledExactlyOnceWith({ flush: false });
		expect(sentry.captureRouterTransitionStart).toHaveBeenCalledTimes(2);
	});
});

describe("what the browser sends to Sentry", () => {
	const page = `https://siru.example/verify/${TOKEN}`;

	it("has no token in events, however deep it is", async () => {
		await load("/");
		const live = new Map([["page", page]]);
		const crumb: Record<string, unknown> = { category: "fetch", data: { url: `/api/verify/${TOKEN}`, from: page, to: "/" } };
		crumb.self = crumb;
		const event = {
			request: { url: page, headers: { Referer: page } },
			transaction: `/verify/${TOKEN}`,
			breadcrumbs: [crumb],
			exception: { values: [{ value: `failed at ${page}`, stacktrace: { frames: [{ filename: page, abs_path: page, lineno: 3 }] } }] },
			sdkProcessingMetadata: { live },
		};
		const { sdkProcessingMetadata, ...sent } = options().beforeSend(event);
		expect(sdkProcessingMetadata.live).toBe(live);
		delete sent.breadcrumbs[0].self;
		expect(JSON.stringify(sent)).not.toContain(TOKEN);
		expect(sent.request.url).toBe("https://siru.example/verify/[redacted]");
		expect(sent.exception.values[0].stacktrace.frames[0].lineno).toBe(3);
	});

	it("has no token in spans", async () => {
		await load("/");
		const span = { name: `/verify/${TOKEN}`, is_segment: true, start_timestamp: 1, attributes: { "url.full": page, "http.response.status_code": 200, list: [page] } };
		expect(options().beforeSendSpan(span)).toEqual({
			...span,
			name: "/verify/[redacted]",
			attributes: { "url.full": "https://siru.example/verify/[redacted]", "http.response.status_code": 200, list: ["https://siru.example/verify/[redacted]"] },
		});
	});
});

it.each([["server", () => import("../sentry.server.config")], ["edge", () => import("../sentry.edge.config")]])("masks events and spans on the %s too", async (_name, loadConfig) => {
	await loadConfig();
	const text = `GET /verify/${TOKEN}`;
	expect(options().beforeSend(text)).toBe("GET /verify/[redacted]");
	expect(options().beforeSendSpan({ name: text, attributes: { "http.target": `/verify/${TOKEN}` } })).toEqual({ name: "GET /verify/[redacted]", attributes: { "http.target": "/verify/[redacted]" } });
});
