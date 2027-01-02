import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestJtcSetup } from "@/lib/data-api/jtc";
import { HEAVY_WRITE_RATE } from "@/lib/rate-limit";
import { jtcSetupSchema } from "@/lib/schemas";

export const POST = createGuildApiHandler({
  role: "manage",
  rate: HEAVY_WRITE_RATE,
  key: "jtc-setup",
  schema: jtcSetupSchema,
  handler: async ({ guildId, authz, data }) => {
    const result = await requestJtcSetup(
      guildId,
      authz.userId,
      data.categoryId,
      data.markerChannelName,
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "입장용 채널을 만들지 못했어요. 잠시 후 다시 시도해 주세요." },
        { status: result.status },
      );
    }

    return NextResponse.json({
      categoryId: data.categoryId,
      markerChannelId: result.markerChannelId,
    });
  },
});
