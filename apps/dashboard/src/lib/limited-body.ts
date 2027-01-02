import { NextResponse } from "next/server";

export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** 업로드 파일 크기에 더하는 multipart 경계와 필드 몫이에요. */
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export interface LimitedBody {
	request: Request;
	exceeded: () => boolean;
}

/** Content-Length는 없거나 틀릴 수 있어서, 읽히는 바이트를 직접 세다가 한도를 넘으면 스트림을 끊어요. */
export function limitBody(request: Request, maxBytes: number): LimitedBody {
	if (!request.body) return { request, exceeded: () => false };
	if (Number(request.headers.get("content-length")) > maxBytes) return { request, exceeded: () => true };

	const source = request.body.getReader();
	let received = 0;
	let over = false;
	const body = new ReadableStream<Uint8Array>(
		{
			async pull(controller) {
				const { done, value } = await source.read();
				if (done) return controller.close();
				received += value.byteLength;
				if (received <= maxBytes) return controller.enqueue(value);
				// 원본을 취소하면 Node가 뒤늦게 온 조각을 닫힌 스트림에 넣다가 처리되지 않은 오류를 내서, 읽기만 멈춰요.
				over = true;
				controller.error(new Error("request body too large"));
			},
		},
		{ highWaterMark: 0 },
	);
	// Next는 요청을 Proxy로 감싸 넘겨서 new Request(request, init)이 실패해요. 필요한 값만 꺼내 새로 만들어요.
	const { url, method, headers, signal } = request;
	const init: RequestInit & { duplex: "half" } = { method, headers, signal, body, duplex: "half" };
	return { request: new Request(url, init), exceeded: () => over };
}

export function bodyTooLargeResponse(): NextResponse {
	return NextResponse.json({ error: "보낸 내용이 너무 커요. 크기를 줄인 뒤 다시 시도해 주세요." }, { status: 413 });
}
