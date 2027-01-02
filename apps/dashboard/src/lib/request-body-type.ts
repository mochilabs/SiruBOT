import { NextResponse } from "next/server";

import { isStateChanging } from "@/lib/request-origin";

export type ApiBodyType = "json" | "multipart";

function hasRequestBody(request: Request): boolean {
	const headers = request.headers;
	// 본문을 알리는 헤더가 하나도 없으면 본문도 없어요. 런타임이 빈 스트림을 넘길 수 있어요.
	if (!headers.has("content-length") && !headers.has("transfer-encoding") && !headers.has("content-type")) return false;
	const lengthHeader = headers.get("content-length");
	if (lengthHeader !== null) {
		const parsed = Number(lengthHeader);
		if (Number.isFinite(parsed) && parsed === 0 && !headers.get("transfer-encoding")) {
			return false;
		}
	}
	if (request.body !== null) return true;
	if (lengthHeader !== null && Number(lengthHeader) > 0) return true;
	return Boolean(request.headers.get("transfer-encoding"));
}

function mediaTypeOf(request: Request): string {
	return (request.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

function unsupportedMediaType(bodyType: ApiBodyType): NextResponse {
	const error =
		bodyType === "multipart"
			? "지원하지 않는 요청 형식이에요. multipart/form-data 형식으로 보내 주세요."
			: "지원하지 않는 요청 형식이에요. JSON 형식으로 보내 주세요.";
	return NextResponse.json({ error }, { status: 415 });
}

export function verifyRequestBodyType(request: Request, bodyType: ApiBodyType = "json"): NextResponse | null {
	if (!isStateChanging(request) || !hasRequestBody(request)) return null;
	// text/plain 폼 제출은 브라우저가 Origin 없이 보낼 수 있어, 짝이 맞는 형식만 받아요.
	const mime = mediaTypeOf(request);
	if (bodyType === "multipart") {
		return mime === "multipart/form-data" ? null : unsupportedMediaType(bodyType);
	}
	return mime === "application/json" || mime.endsWith("+json") ? null : unsupportedMediaType(bodyType);
}
