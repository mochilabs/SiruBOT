import { NextResponse } from "next/server";
import { securityGateActionSchema } from "@sirubot/utils/security";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
	authorizeDashboardAdmin,
	authorizeGuildManage,
	authorizeGuildMember,
	authorizeUser,
	deniedGuildManage,
} from "@/lib/api-guards";
import { isGuildInstalled } from "@/lib/guild-installed";
import { guardRateLimit } from "@/lib/rate-limit";

import { createGuildApiHandler } from "./api-handler";

vi.mock("@/lib/api-guards", async () => {
	const denied = (prefix: string) => (authz: { status: number }) => NextResponse.json({ error: `${prefix}:${authz.status}` }, { status: authz.status });
	return {
		authorizeGuildManage: vi.fn(),
		authorizeGuildMember: vi.fn(),
		authorizeUser: vi.fn(),
		authorizeDashboardAdmin: vi.fn(),
		deniedGuildManage: vi.fn(denied("manage")),
		deniedGuildMember: vi.fn(denied("member")),
		deniedUser: vi.fn(denied("user")),
	};
});

vi.mock("@/lib/guild-installed", () => ({ isGuildInstalled: vi.fn() }));

vi.mock("@/lib/rate-limit", () => ({
	guardRateLimit: vi.fn().mockResolvedValue(null),
	rateKey: (...parts: (string | null | undefined)[]) => parts.map((part) => part ?? "-").join(":"),
}));

const RULE = { limit: 12, windowMs: 60_000 };

function makeRequest(body?: unknown): Request {
	if (body === undefined) return new Request("http://localhost/api/test");
	return new Request("http://localhost/api/test", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
}

const guildContext = { params: Promise.resolve({ id: "guild-1" }) };

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(authorizeGuildManage).mockResolvedValue({ ok: true, token: "token-1", userId: "user-1" });
	vi.mocked(authorizeGuildMember).mockResolvedValue({ ok: true, token: "token-1", userId: "user-1" });
	vi.mocked(authorizeUser).mockResolvedValue({ ok: true, userId: "user-1" });
	vi.mocked(authorizeDashboardAdmin).mockResolvedValue({ ok: true, userId: "user-1" });
	vi.mocked(guardRateLimit).mockResolvedValue(null);
	vi.mocked(isGuildInstalled).mockResolvedValue(true);
});

describe("createGuildApiHandler — 게이트 순서", () => {
	it("인가 실패 시 레이트리밋·핸들러를 호출하지 않고 denied 응답을 돌려줘요", async () => {
		vi.mocked(authorizeGuildManage).mockResolvedValue({ ok: false, status: 403 });
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));

		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "test", handler });
		const res = await route(makeRequest(), guildContext);

		expect(res.status).toBe(403);
		await expect(res.json()).resolves.toEqual({ error: "manage:403" });
		expect(deniedGuildManage).toHaveBeenCalledTimes(1);
		expect(guardRateLimit).not.toHaveBeenCalled();
		expect(handler).not.toHaveBeenCalled();
	});

	it("레이트리밋 초과 시 429를 그대로 돌려주고 핸들러를 호출하지 않아요", async () => {
		vi.mocked(guardRateLimit).mockResolvedValue(NextResponse.json({ error: "rate" }, { status: 429 }));
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));

		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "test", handler });
		const res = await route(makeRequest(), guildContext);

		expect(res.status).toBe(429);
		expect(handler).not.toHaveBeenCalled();
	});

	it("기본 버킷 키는 key:userId:guildId예요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "bucket", handler });
		await route(makeRequest(), guildContext);

		expect(guardRateLimit).toHaveBeenCalledWith("bucket:user-1:guild-1", RULE);
	});

	it("user/admin 역할은 버킷 키에 guildId를 넣지 않아요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({ role: "user", rate: RULE, key: "bucket", handler });
		await route(makeRequest(), { params: Promise.resolve({ id: "playlist-1" }) });

		expect(guardRateLimit).toHaveBeenCalledWith("bucket:user-1", RULE);
	});

	it("rateKey 오버라이드가 기본 조립을 대신해요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({
			role: "user",
			rate: RULE,
			key: "bucket",
			rateKey: ({ key, userId, params }) => `${key}:${userId}:${params.id}`,
			handler,
		});
		await route(makeRequest(), { params: Promise.resolve({ id: "playlist-1" }) });

		expect(guardRateLimit).toHaveBeenCalledWith("bucket:user-1:playlist-1", RULE);
	});

	it("rate: null이면 레이트리밋을 건너뛰어요 (SSE·공용 헬퍼 위임)", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({ role: "manage", rate: null, handler });
		await route(makeRequest(), guildContext);

		expect(guardRateLimit).not.toHaveBeenCalled();
		expect(handler).toHaveBeenCalledTimes(1);
	});
});

describe("createGuildApiHandler — role별 게이트 라우팅", () => {
	it("member는 authorizeGuildMember + deniedGuildMember를 써요", async () => {
		vi.mocked(authorizeGuildMember).mockResolvedValue({ ok: false, status: 403 });
		const route = createGuildApiHandler({ role: "member", rate: RULE, key: "t", handler: async () => NextResponse.json({}) });
		const res = await route(makeRequest(), guildContext);

		expect(authorizeGuildMember).toHaveBeenCalledWith("guild-1");
		expect(res.status).toBe(403);
		await expect(res.json()).resolves.toEqual({ error: "member:403" });
	});

	it("user는 authorizeUser를 쓰고 길드 인자를 넘기지 않아요", async () => {
		vi.mocked(authorizeUser).mockResolvedValue({ ok: false, status: 401 });
		const route = createGuildApiHandler({ role: "user", rate: RULE, key: "t", handler: async () => NextResponse.json({}) });
		const res = await route(makeRequest(), { params: Promise.resolve({}) });

		expect(authorizeUser).toHaveBeenCalledWith();
		expect(res.status).toBe(401);
	});

	it("admin은 authorizeDashboardAdmin을 써요", async () => {
		vi.mocked(authorizeDashboardAdmin).mockResolvedValue({ ok: false, status: 403 });
		const route = createGuildApiHandler({ role: "admin", rate: RULE, key: "t", handler: async () => NextResponse.json({}) });
		const res = await route(makeRequest(), { params: Promise.resolve({}) });

		expect(authorizeDashboardAdmin).toHaveBeenCalledWith();
		expect(res.status).toBe(403);
	});
});

describe("createGuildApiHandler — 본문 스키마", () => {
	const schema = z.object({ volume: z.number().int().min(0).max(100) });

	it("검증 통과 본문이 data로 핸들러에 전달돼요", async () => {
		const handler = vi.fn().mockImplementation(async ({ data }) => NextResponse.json({ received: data }));
		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "t", schema, handler });
		const res = await route(makeRequest({ volume: 42 }), guildContext);

		await expect(res.json()).resolves.toEqual({ received: { volume: 42 } });
	});

	it("검증 실패면 invalidMessage로 400을 돌려주고 핸들러는 부르지 않아요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({}));
		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "t", schema, invalidMessage: "고정 메시지예요.", handler });
		const res = await route(makeRequest({ volume: 150 }), guildContext);

		expect(res.status).toBe(400);
		await expect(res.json()).resolves.toEqual({ error: "고정 메시지예요." });
		expect(handler).not.toHaveBeenCalled();
	});

	it("invalidMessage가 없으면 zodError 첫 이슈 메시지를 내려요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({}));
		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "t", schema, handler });
		const res = await route(makeRequest({ volume: 150 }), guildContext);

		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: string };
		expect(body.error).toContain("volume:");
	});

	it("미등록 필드가 섞이면 parseSettingBody 공통 계약대로 400으로 거절해요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({}));
		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "t", schema, handler });
		const res = await route(makeRequest({ volume: 42, junk: 1 }), guildContext);

		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: string };
		expect(body.error).toContain("지원하지 않는 설정 항목");
		expect(handler).not.toHaveBeenCalled();
	});

	it("여러 모양을 받는 스키마는 모든 모양의 필드를 받고, 어디에도 없는 필드는 거절해요", async () => {
		const handler = vi.fn().mockImplementation(async ({ data }) => NextResponse.json(data));
		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "t", schema: securityGateActionSchema, handler });
		const gateOn = { op: "gateOn", channelId: "100000000000000001", roleId: "100000000000000002" };

		const accepted = await route(makeRequest(gateOn), guildContext);
		expect(accepted.status).toBe(200);
		await expect(accepted.json()).resolves.toEqual(gateOn);
		expect((await route(makeRequest({ op: "gateOff" }), guildContext)).status).toBe(200);
		expect((await route(makeRequest({ ...gateOn, junk: 1 }), guildContext)).status).toBe(400);
		expect((await route(makeRequest({ op: "gateOn" }), guildContext)).status).toBe(400);
		expect(handler).toHaveBeenCalledTimes(2);
	});

	it("필드 목록을 알 수 없는 스키마는 라우트를 만들 때 바로 실패해요", () => {
		const build = () => createGuildApiHandler({ role: "manage", rate: RULE, key: "t", schema: schema.transform((value) => value), handler: vi.fn() });
		expect(build).toThrow(TypeError);
	});

	it("JSON이 깨져 있으면 null로 떨어져 400 스키마 검증으로 이어져요", async () => {
		const request = new Request("http://localhost/api/test", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{not-json",
		});
		const handler = vi.fn().mockResolvedValue(NextResponse.json({}));
		const route = createGuildApiHandler({ role: "manage", rate: RULE, key: "t", schema, invalidMessage: "고정 메시지예요.", handler });
		const res = await route(request, guildContext);

		expect(res.status).toBe(400);
		expect(handler).not.toHaveBeenCalled();
	});

	it("manage 라우트에서 guildId·authz.token·params가 컨텍스트로 전달돼요", async () => {
		const handler = vi.fn().mockImplementation(async ({ guildId, authz, params }) => NextResponse.json({ guildId, token: authz.token, extra: params.cmdId }));
		const route = createGuildApiHandler({ role: "member", rate: RULE, key: "t", handler });
		const res = await route(makeRequest(), { params: Promise.resolve({ id: "guild-1", cmdId: "cmd-9" }) });

		await expect(res.json()).resolves.toEqual({ guildId: "guild-1", token: "token-1", extra: "cmd-9" });
	});
});

describe("createGuildApiHandler — 봇이 없는 서버", () => {
	const requestWith = (method: string) => new Request("http://localhost/api/test", { method });
	const run = async (role: "manage" | "member", method: string) => {
		vi.mocked(isGuildInstalled).mockResolvedValue(false);
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const res = await createGuildApiHandler({ role, rate: null, handler })(requestWith(method), guildContext);
		return { res, handler };
	};

	it.each(["POST", "PUT", "PATCH"])("관리자의 %s는 409로 막고 핸들러를 부르지 않아요", async (method) => {
		const { res, handler } = await run("manage", method);
		expect(res.status).toBe(409);
		expect(handler).not.toHaveBeenCalled();
	});

	it.each(["GET", "DELETE"])("조회와 삭제(%s)는 그대로 돼요", async (method) => {
		const { res } = await run("manage", method);
		expect(res.status).toBe(200);
		expect(isGuildInstalled).not.toHaveBeenCalled();
	});

	it("설치 확인이 실패하면 한국어 500이에요", async () => {
		vi.mocked(isGuildInstalled).mockRejectedValueOnce(new Error("db down"));
		const handler = vi.fn();
		const res = await createGuildApiHandler({ role: "manage", rate: null, handler })(requestWith("POST"), guildContext);
		expect(res.status).toBe(500);
		expect((await res.json()).error).toContain("다시 시도해 주세요");
		expect(handler).not.toHaveBeenCalled();
	});

	it("멤버 권한 라우트는 확인하지 않아요", async () => {
		const { res } = await run("member", "POST");
		expect(res.status).toBe(200);
	});
});

describe("createGuildApiHandler — 본문 크기", () => {
	const LIMIT = 64;

	function streamedRequest(totalBytes: number) {
		const chunk = new Uint8Array(16).fill(0x20);
		let sent = 0;
		const body = new ReadableStream<Uint8Array>({
			pull(controller) {
				if (sent >= totalBytes) return controller.close();
				sent += chunk.byteLength;
				controller.enqueue(chunk);
			},
		});
		const init: RequestInit & { duplex: "half" } = {
			method: "POST",
			headers: { "content-type": "application/json" },
			body,
			duplex: "half",
		};
		return { request: new Request("http://localhost/api/test", init), sentBytes: () => sent };
	}

	it("길이 헤더 없이 온 큰 본문은 끝까지 읽지 않고 413이에요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({ role: "manage", rate: null, schema: z.object({ a: z.string() }), maxBodyBytes: LIMIT, handler });
		const { request, sentBytes } = streamedRequest(1_000_000);
		const res = await route(request, guildContext);
		expect(res.status).toBe(413);
		expect(handler).not.toHaveBeenCalled();
		expect(sentBytes()).toBeLessThan(1_000);
	});

	it("핸들러가 직접 읽는 업로드도 한도를 넘으면 413이에요", async () => {
		const route = createGuildApiHandler({
			role: "manage",
			rate: null,
			bodyType: "multipart",
			maxBodyBytes: LIMIT,
			handler: async ({ request }) => {
				const form = await request.formData().catch(() => null);
				return NextResponse.json({ ok: form !== null }, { status: form ? 200 : 400 });
			},
		});
		const form = new FormData();
		form.append("file", new File([new Uint8Array(1_000)], "a.png", { type: "image/png" }));
		expect((await route(new Request("http://localhost/api/test", { method: "POST", body: form }), guildContext)).status).toBe(413);
	});

	it("Next가 Proxy로 감싼 요청의 본문도 읽어요", async () => {
		const original = new Request("http://localhost/api/test", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ a: "ok" }),
		});
		const proxied = new Proxy(original, {
			get(target, key) {
				const value = Reflect.get(target, key, target);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({ role: "manage", rate: null, schema: z.object({ a: z.string() }), handler });
		expect((await route(proxied, guildContext)).status).toBe(200);
		expect(handler).toHaveBeenCalledWith(expect.objectContaining({ data: { a: "ok" } }));
	});

	it("Content-Length가 한도보다 크면 읽기 전에 막아요", async () => {
		const handler = vi.fn();
		const request = new Request("http://localhost/api/test", {
			method: "POST",
			body: "{}",
			headers: { "content-type": "application/json", "content-length": "100000" },
		});
		expect((await createGuildApiHandler({ role: "manage", rate: null, maxBodyBytes: LIMIT, handler })(request, guildContext)).status).toBe(413);
		expect(handler).not.toHaveBeenCalled();
		expect(request.bodyUsed).toBe(false);
	});

	it("한도 안의 업로드는 그대로 읽혀요", async () => {
		const route = createGuildApiHandler({
			role: "manage",
			rate: null,
			bodyType: "multipart",
			handler: async ({ request }) => {
				const file = (await request.formData()).get("file") as File;
				return NextResponse.json({ size: file.size, name: file.name });
			},
		});
		const form = new FormData();
		form.append("file", new File([new Uint8Array(100_000)], "a.png", { type: "image/png" }));
		const res = await route(new Request("http://localhost/api/test", { method: "POST", body: form }), guildContext);
		await expect(res.json()).resolves.toEqual({ size: 100_000, name: "a.png" });
	});
});

describe("createGuildApiHandler — CSRF 출처 및 Content-Type 검증", () => {
	it("교차 출처 또는 same-site 상태 변경 요청을 403으로 차단해요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({ role: "manage", rate: null, handler });

		const crossOrigin = new Request("http://localhost/api/test", {
			method: "POST",
			headers: { Origin: "https://evil.example", "content-type": "application/json" },
			body: "{}",
		});
		expect((await route(crossOrigin, guildContext)).status).toBe(403);

		const sameSite = new Request("http://localhost/api/test", {
			method: "DELETE",
			headers: { Origin: "http://localhost", "Sec-Fetch-Site": "same-site" },
		});
		expect((await route(sameSite, guildContext)).status).toBe(403);
		expect(handler).not.toHaveBeenCalled();
	});

	it("JSON 라우트에 비-JSON 본문이 오면 415를 반환해요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const route = createGuildApiHandler({ role: "manage", rate: null, handler });

		const textBody = new Request("http://localhost/api/test", {
			method: "POST",
			body: "plain=text",
		});
		expect((await route(textBody, guildContext)).status).toBe(415);

		const form = new FormData();
		form.append("a", "b");
		const formBody = new Request("http://localhost/api/test", {
			method: "POST",
			body: form,
		});
		expect((await route(formBody, guildContext)).status).toBe(415);
		expect(handler).not.toHaveBeenCalled();
	});

	it("본문이 없는 상태 변경 요청은 Content-Type 없이도 허용하고 multipart 라우트는 JSON을 415로 막아요", async () => {
		const handler = vi.fn().mockResolvedValue(NextResponse.json({ ok: true }));
		const jsonRoute = createGuildApiHandler({ role: "manage", rate: null, handler });
		expect((await jsonRoute(new Request("http://localhost/api/test", { method: "DELETE" }), guildContext)).status).toBe(200);

		const multipartRoute = createGuildApiHandler({ role: "manage", rate: null, bodyType: "multipart", handler });
		const jsonReq = new Request("http://localhost/api/test", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{}",
		});
		expect((await multipartRoute(jsonReq, guildContext)).status).toBe(415);
	});
});
