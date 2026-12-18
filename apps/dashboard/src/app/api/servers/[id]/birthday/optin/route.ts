import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { setMyBirthdayOptIn } from "@/lib/birthday-celebration";
import { db } from "@/lib/db";
import { WRITE_RATE } from "@/lib/rate-limit";

const bodySchema = z.object({ enabled: z.boolean() });

export const PUT = createGuildApiHandler({
  role: "member",
  rate: WRITE_RATE,
  key: "birthday-optin-put",
  schema: bodySchema,
  invalidMessage: "올바르지 않은 요청 형식",
  handler: async ({ guildId, authz, data }) => {
    const installed = await db.guild.findUnique({ where: { id: guildId }, select: { id: true } });
    if (!installed) return NextResponse.json({ error: "SiruBOT이 설치된 서버가 아닙니다." }, { status: 404 });
    await setMyBirthdayOptIn(guildId, authz.userId, data.enabled);
    return NextResponse.json({ enabled: data.enabled });
  },
});
