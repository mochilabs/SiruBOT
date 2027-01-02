import { NextResponse } from "next/server";
import { MUSIC_CHART_SIZE, musicChartIdSchema } from "@sirubot/utils/charts";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestPlayerPlayChart } from "@/lib/data-api/player-web";
import { WRITE_RATE } from "@/lib/rate-limit";

const playChartSchema = z.object({
  chartId: musicChartIdSchema,
  count: z.number().int().min(1).max(MUSIC_CHART_SIZE),
});

export const POST = createGuildApiHandler({
  role: "member",
  rate: WRITE_RATE,
  key: "player-play-chart",
  schema: playChartSchema,
  invalidMessage: "재생할 차트가 올바르지 않아요.",
  handler: async ({ guildId, authz, data }) => {
    const result = await requestPlayerPlayChart(guildId, authz.userId, data.chartId, data.count);
    if (!result.ok) {
      return NextResponse.json({ error: result.error ?? "차트를 재생하지 못했어요." }, { status: result.status });
    }
    return NextResponse.json({ ok: true, play: result.play });
  },
});
