import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { dataApiFailResponse, dataApiUserMessage, forwardDataApiPost } from "@/lib/data-api/client";
import { READ_RATE } from "@/lib/rate-limit";
import type { YouTubeResolveResponse } from "@/types/social";

const bodySchema = z.object({
  input: z.string().trim().min(1).max(200),
});

const FALLBACK = "YouTube 채널 확인 실패";

export const POST = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "social-youtube-resolve",
  schema: bodySchema,
  invalidMessage: "올바르지 않은 요청 형식",
  handler: async ({ data }) => {
    const result = await forwardDataApiPost<YouTubeResolveResponse>(
      `/v1/social/youtube/resolve`,
      data,
    );
    if (!result.ok) {
      return dataApiFailResponse({ ...result, message: dataApiUserMessage(result.message, null) }, FALLBACK);
    }

    return NextResponse.json(result.data);
  },
});
