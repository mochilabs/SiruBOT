import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import { READ_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
  role: "user",
  rate: READ_RATE,
  key: "profile-tts-get",
  handler: async ({ authz }) => {
    const rows = await db.ttsUserSetting.findMany({
      where: { userId: authz.userId, voice: { not: null } },
      select: { guildId: true, voice: true },
    });
    const voices: Record<string, string> = {};
    for (const row of rows) if (row.voice) voices[row.guildId] = row.voice;
    return NextResponse.json({ voices });
  },
});
