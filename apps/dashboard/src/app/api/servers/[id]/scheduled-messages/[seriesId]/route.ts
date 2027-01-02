import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { WRITE_RATE } from "@/lib/rate-limit";
import { deleteScheduledMessage } from "@/lib/scheduled-messages";

const seriesIdSchema = z.string().uuid();

export const DELETE = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "scheduled-messages-delete",
  handler: async ({ guildId, params }) => {
    const seriesId = seriesIdSchema.safeParse(params.seriesId);
    if (!seriesId.success) {
      return NextResponse.json({ error: "예약 ID가 올바르지 않아요." }, { status: 400 });
    }
    const removed = await deleteScheduledMessage(guildId, seriesId.data);
    if (!removed) {
      return NextResponse.json({ error: "예약을 찾을 수 없어요." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  },
});
