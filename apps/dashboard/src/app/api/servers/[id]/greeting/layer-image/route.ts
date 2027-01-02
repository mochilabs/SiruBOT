import { createGuildApiHandler } from "@/lib/api-handler";
import { GREETING_UPLOAD_BODY_BYTES, handleGreetingImageUpload } from "@/lib/greeting-image";

// 레이트리밋은 handleGreetingImageUpload 내부에서 "greeting-layer-image" 키로 걸어요.
export const POST = createGuildApiHandler({
	role: "manage",
	rate: null,
	bodyType: "multipart",
	maxBodyBytes: GREETING_UPLOAD_BODY_BYTES,
	handler: ({ guildId, request, authz }) =>
		handleGreetingImageUpload(request, authz, guildId, {
			rateLimitAction: "greeting-layer-image",
			dataApiPath: "/v1/image/member-card/layer-image",
			label: "이미지",
			logName: "layer image",
		}),
});
