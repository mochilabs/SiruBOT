import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { dataApiFailResponse, dataApiUserMessage, forwardDataApiPost } from "@/lib/data-api/client";
import { READ_RATE } from "@/lib/rate-limit";
import type { TwitchResolveResponse } from "@/types/social";

const bodySchema = z.object({
  login: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_]{4,25}$/, "올바르지 않은 Twitch 아이디 형식"),
});

const FALLBACK = "Twitch 사용자 확인 실패";

export const POST = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "social-twitch-resolve",
  schema: bodySchema,
  invalidMessage: "올바르지 않은 요청 형식",
  handler: async ({ data }) => {
    const result = await forwardDataApiPost<TwitchResolveResponse>(
      `/v1/social/twitch/resolve`,
      data,
    );
    if (!result.ok) {
      return dataApiFailResponse({ ...result, message: dataApiUserMessage(result.message, null) }, FALLBACK);
    }

    return NextResponse.json(result.data);
  },
});
