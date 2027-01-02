import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import { WRITE_RATE } from "@/lib/rate-limit";

export const DELETE = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "ai-history-delete",
  handler: async ({ guildId }) => {
    const result = await db.channelChatHistory.deleteMany({
      where: { guildId },
    });
    return NextResponse.json({ deleted: result.count });
  },
});
