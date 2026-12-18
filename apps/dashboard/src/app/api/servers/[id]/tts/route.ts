import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import { WRITE_RATE } from "@/lib/rate-limit";

const voiceSchema = z.object({
  voice: z.string().trim().min(1).max(120).nullable(),
});

export const PUT = createGuildApiHandler({
  role: "member",
  rate: WRITE_RATE,
  key: "tts-me-put",
  schema: voiceSchema,
  invalidMessage: "올바르지 않은 음성 설정",
  handler: async ({ guildId, authz, data }) => {
    const installed = await db.guild.findUnique({ where: { id: guildId }, select: { id: true } });
    if (!installed) return NextResponse.json({ error: "SiruBOT이 설치된 서버가 아닙니다." }, { status: 404 });
    await db.ttsUserSetting.upsert({
      where: { guildId_userId: { guildId, userId: authz.userId } },
      create: { guildId, userId: authz.userId, voice: data.voice },
      update: { voice: data.voice },
    });
    return NextResponse.json({ voice: data.voice });
  },
});
