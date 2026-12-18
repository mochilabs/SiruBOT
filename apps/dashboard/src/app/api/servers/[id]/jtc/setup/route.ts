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
        { error: result.error ?? "마커 채널 준비 실패" },
        { status: result.status },
      );
    }

    return NextResponse.json({
      categoryId: data.categoryId,
      markerChannelId: result.markerChannelId,
    });
  },
});
