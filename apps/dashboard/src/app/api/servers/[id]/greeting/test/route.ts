import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { dataApiFailResponse, forwardDataApiPost } from "@/lib/data-api/client";
import { WRITE_RATE } from "@/lib/rate-limit";

const testSchema = z.object({
	kind: z.enum(["welcome", "goodbye"], "올바르지 않은 인사 유형"),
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
					? "테스트 전송 요청 거부됨"
					: "봇에 테스트 전송 요청 실패",
			);
		}

		const requestId = result.data?.requestId;
		if (typeof requestId !== "string" || requestId.length === 0) {
			console.error(`Greeting send response without requestId (guild ${guildId})`);
			return NextResponse.json({ error: "테스트 전송 결과 추적 실패" }, { status: 502 });
		}

		return NextResponse.json({ requestId });
	},
});
