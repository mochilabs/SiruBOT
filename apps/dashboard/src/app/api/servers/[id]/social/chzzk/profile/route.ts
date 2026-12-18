import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { dataApiFailResponse, dataApiUserMessage, forwardDataApiPost } from "@/lib/data-api/client";
import { READ_RATE } from "@/lib/rate-limit";
import type { ChzzkProfileResponse } from "@/types/social";

const bodySchema = z.object({
  channelId: z.string().trim().min(8).max(64),
});

const FALLBACK = "치지직 채널 정보 불러오기 실패";

export const POST = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "social-chzzk-profile",
  schema: bodySchema,
  invalidMessage: "올바르지 않은 요청 형식",
  handler: async ({ data }) => {
    const result = await forwardDataApiPost<ChzzkProfileResponse>(
      `/v1/social/chzzk/profile`,
      data,
    );
    if (!result.ok) {
      return dataApiFailResponse({ ...result, message: dataApiUserMessage(result.message, null) }, FALLBACK);
    }

    return NextResponse.json(result.data);
  },
});
