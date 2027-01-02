import { NextResponse } from "next/server";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const HOST_PATTERN = /^(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d+)?$/i;
const LOCAL_HOST_PATTERN = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::|$)/i;

function parseHttpOrigin(raw: string | null | undefined): string | null {
	if (!raw) return null;
	try {
		const url = new URL(raw);
		if (url.protocol !== "http:" && url.protocol !== "https:") return null;
		return url.origin;
	} catch {
		return null;
	}
}

function firstHeaderValue(value: string | null): string | null {
	const first = value?.split(",")[0]?.trim();
	return first || null;
}

function resolveProto(headers: Headers, requestUrl: string, host: string): "http" | "https" {
	const forwarded = firstHeaderValue(headers.get("x-forwarded-proto"))?.toLowerCase();
	if (forwarded === "http" || forwarded === "https") return forwarded;
	try {
		const protocol = new URL(requestUrl).protocol;
		if (protocol === "http:" || protocol === "https:") return protocol === "http:" ? "http" : "https";
	} catch {
		// fall through to host heuristic
	}
	return LOCAL_HOST_PATTERN.test(host) ? "http" : "https";
}

function originOf(proto: "http" | "https", host: string): string | null {
	try {
		return new URL(`${proto}://${host}`).origin;
	} catch {
		return null;
	}
}

export function getAllowedRequestOrigins(request: Request): Set<string> {
	const origins = new Set<string>();
	const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
	const host = firstHeaderValue(request.headers.get("host"));

	const headerHost = forwardedHost && HOST_PATTERN.test(forwardedHost) ? forwardedHost : host && HOST_PATTERN.test(host) ? host : null;
	if (headerHost) {
		// 브라우저의 Origin과 같게 기본 포트를 떼어요 (example.com:443은 https://example.com).
		const origin = originOf(resolveProto(request.headers, request.url, headerHost), headerHost);
		if (origin) origins.add(origin);
	} else {
		const urlOrigin = parseHttpOrigin(request.url);
		if (urlOrigin) origins.add(urlOrigin);
	}

	const appOrigin = parseHttpOrigin(process.env.NEXT_PUBLIC_APP_URL);
	if (appOrigin) origins.add(appOrigin);

	return origins;
}

export function isStateChanging(request: Request): boolean {
	return STATE_CHANGING_METHODS.has(request.method.toUpperCase());
}

export function verifySameOrigin(request: Request): NextResponse | null {
	if (!isStateChanging(request)) return null;

	const forbidden = () => NextResponse.json({ error: "허용되지 않은 요청 출처예요." }, { status: 403 });

	const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
	if (secFetchSite && secFetchSite !== "same-origin") {
		return forbidden();
	}

	const allowedOrigins = getAllowedRequestOrigins(request);
	const originHeader = request.headers.get("origin")?.trim();
	if (originHeader) {
		const parsedOrigin = parseHttpOrigin(originHeader);
		if (!parsedOrigin || !allowedOrigins.has(parsedOrigin)) {
			return forbidden();
		}
		return null;
	}

	const refererHeader = request.headers.get("referer")?.trim();
	if (refererHeader) {
		const parsedReferer = parseHttpOrigin(refererHeader);
		if (!parsedReferer || !allowedOrigins.has(parsedReferer)) {
			return forbidden();
		}
	}

	return null;
}
