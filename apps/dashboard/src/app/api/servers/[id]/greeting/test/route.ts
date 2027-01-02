import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { dataApiFailResponse, forwardDataApiPost } from "@/lib/data-api/client";
import { WRITE_RATE } from "@/lib/rate-limit";

const testSchema = z.object({
	kind: z.enum(["welcome", "goodbye"], "인사 유형이 올바르지 않아요."),
});

interface DataApiGreetingSendResult {
	ok: boolean;
	requestId: string;
}

export const POST = createGuildApiHandler({
	role: "manage",
	rate: WRITE_RATE,
	key: "greeting-test",
	schema: testSchema,
	handler: async ({ guildId, authz, data }) => {
		const result = await forwardDataApiPost<DataApiGreetingSendResult>("/v1/internal/greeting/send", {
			guildId,
			kind: data.kind,
			userId: authz.userId,
		});
		if (!result.ok) {
			return dataApiFailResponse(
				result,
				result.status < 500
					? "테스트 요청이 거부됐어요."
					: "시루에게 테스트 요청을 전달하지 못했어요. 잠시 후 다시 시도해 주세요.",
			);
		}

		const requestId = result.data?.requestId;
		if (typeof requestId !== "string" || requestId.length === 0) {
			console.error(`Greeting send response without requestId (guild ${guildId})`);
			return NextResponse.json({ error: "테스트 결과를 추적하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 502 });
		}

		return NextResponse.json({ requestId });
	},
});
