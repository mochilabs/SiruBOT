import { describe, expect, it } from "vitest";

import { parseUploadedImageFile } from "./greeting-image";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01]);

describe("parseUploadedImageFile", () => {
	it("유효한 이미지 매직 바이트와 MIME을 data URI로 변환해요", async () => {
		const file = new File([PNG_BYTES], "avatar.png", { type: "image/png" });
		const parsed = await parseUploadedImageFile(file);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.mime).toBe("image/png");
		expect(parsed.dataUri.startsWith("data:image/png;base64,")).toBe(true);
	});

	it("MIME 헤더를 속인 비이미지 파일은 매직 바이트 검사로 거부해요", async () => {
		const fakePng = new File([new TextEncoder().encode("<svg>xss</svg>")], "evil.png", {
			type: "image/png",
		});
		const parsed = await parseUploadedImageFile(fakePng);
		expect(parsed.ok).toBe(false);
	});

	it("allowGif가 false이면 GIF 매직 바이트도 거부해요", async () => {
		const gif = new File([GIF_BYTES], "anim.gif", { type: "image/gif" });
		const parsed = await parseUploadedImageFile(gif, { allowGif: false });
		expect(parsed.ok).toBe(false);
	});
});
