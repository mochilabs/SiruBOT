import { NextResponse } from "next/server";
import { sniffImageMime } from "@sirubot/utils/storage";
import { z } from "zod";

import { dataApiFailResponse, forwardDataApiPost } from "@/lib/data-api/client";
import { MULTIPART_OVERHEAD_BYTES } from "@/lib/limited-body";
import { guardRateLimit, HEAVY_WRITE_RATE, rateKey } from "@/lib/rate-limit";

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const GREETING_UPLOAD_BODY_BYTES = MAX_IMAGE_BYTES + MULTIPART_OVERHEAD_BYTES;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const ALLOWED_BACKGROUND_TYPES = new Set([...ALLOWED_IMAGE_TYPES, "image/gif"]);
const MAX_SAVED_DATA_URI_LENGTH = 1_500_000;
const SAVED_DATA_URI_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const SAVED_BACKGROUND_DATA_URI_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

export interface UploadedImageOptions {
	maxBytes?: number;
	allowGif?: boolean;
	missingMessage?: string;
	tooLargeMessage?: string;
}

export type ParsedUploadedImage =
	| { ok: true; dataUri: string; mime: string }
	| { ok: false; error: string };

export async function parseUploadedImageFile(
	file: FormDataEntryValue | null,
	options: UploadedImageOptions = {},
): Promise<ParsedUploadedImage> {
	const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;
	const allowGif = options.allowGif ?? true;

	if (!(file instanceof File) || file.size === 0) {
		return { ok: false, error: options.missingMessage ?? "이미지를 선택해 주세요." };
	}
	if (file.size > maxBytes) {
		const maxMb = Math.floor(maxBytes / 1024 / 1024);
		return {
			ok: false,
			error: options.tooLargeMessage ?? `이미지가 너무 커요. 최대 ${maxMb}MB까지 올릴 수 있어요.`,
		};
	}

	const allowedTypes = allowGif ? ALLOWED_BACKGROUND_TYPES : ALLOWED_IMAGE_TYPES;
	const unsupportedError = allowGif ? "PNG, JPEG, WebP, GIF 형식만 지원해요." : "PNG, JPEG, WebP 형식만 지원해요.";
	if (!allowedTypes.has(file.type)) {
		return { ok: false, error: unsupportedError };
	}

	const bytes = new Uint8Array(await file.arrayBuffer());
	const mime = sniffImageMime(bytes);
	if (!mime || !allowedTypes.has(mime)) {
		return { ok: false, error: unsupportedError };
	}

	return {
		ok: true,
		mime,
		dataUri: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`,
	};
}

export interface GreetingImageUploadOptions {
	rateLimitAction: string;
	dataApiPath: string;
	label: string;
	logName: string;
	allowGif?: boolean;
}

export async function handleGreetingImageUpload(
	request: Request,
	authz: { userId: string },
	guildId: string,
	options: GreetingImageUploadOptions,
): Promise<NextResponse> {
	const limited = await guardRateLimit(
		rateKey(options.rateLimitAction, authz.userId, guildId),
		HEAVY_WRITE_RATE,
	);
	if (limited) return limited;

	const form = await request.formData().catch(() => null);
	if (!form) {
		return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
	}

	const parsed = await parseUploadedImageFile(form.get("file"), {
		maxBytes: MAX_IMAGE_BYTES,
		allowGif: options.allowGif ?? false,
		missingMessage: `${options.label}를 선택해 주세요.`,
		tooLargeMessage: `${options.label}이(가) 너무 커요. 최대 3MB까지 올릴 수 있어요.`,
	});
	if (!parsed.ok) {
		return NextResponse.json({ error: parsed.error }, { status: 400 });
	}

	const result = await forwardDataApiPost<{ dataUri: string }>(options.dataApiPath, {
		dataUri: parsed.dataUri,
	});
	if (!result.ok) {
		return dataApiFailResponse(result, `${options.label}을(를) 준비하지 못했어요. 잠시 후 다시 시도해 주세요.`);
	}

	const savedCheck = z
		.string()
		.regex(options.allowGif ? SAVED_BACKGROUND_DATA_URI_PATTERN : SAVED_DATA_URI_PATTERN)
		.max(MAX_SAVED_DATA_URI_LENGTH)
		.safeParse(result.data?.dataUri);
	if (!savedCheck.success) {
		console.error(
			`Greeting ${options.logName} response off-spec (guild ${guildId}), length: ${result.data?.dataUri.length ?? 0}`,
		);
		return NextResponse.json(
			{ error: `${options.label} 저장 형식이 올바르지 않아요. 잠시 후 다시 시도해 주세요.` },
			{ status: 502 },
		);
	}

	return NextResponse.json({ dataUri: savedCheck.data });
}
