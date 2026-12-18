import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestPanelPost } from "@/lib/data-api/panel";
import { WRITE_RATE } from "@/lib/rate-limit";

const postSchema = z.object({
  channelId: z
    .string()
    .regex(/^\d{17,20}$/, "올바른 ID 형식이 아닙니다.")
    .optional(),
});

export const POST = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "ticket-panel-post",
  schema: postSchema,
  handler: async ({ guildId, data }) => {
    const result = await requestPanelPost(guildId, "ticket", {
      channelId: data.channelId,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "티켓 패널 게시 실패" },
        { status: result.status >= 400 ? result.status : 502 },
      );
    }
    return NextResponse.json({
      ok: true,
      messageId: result.messageId,
      channelId: result.channelId,
    });
  },
});
