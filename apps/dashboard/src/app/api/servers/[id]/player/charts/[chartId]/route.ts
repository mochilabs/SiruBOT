import { NextResponse } from "next/server";
import { type MusicChart, musicChartIdSchema } from "@sirubot/utils/charts";

import { createGuildApiHandler } from "@/lib/api-handler";
import { dataApiFailResponse, forwardDataApiGet } from "@/lib/data-api/client";
import { READ_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
  role: "member",
  rate: READ_RATE,
  key: "player-charts-get",
  handler: async ({ params }) => {
    const chartId = musicChartIdSchema.safeParse(params.chartId);
    if (!chartId.success) return NextResponse.json({ error: "없는 차트예요." }, { status: 404 });
    const result = await forwardDataApiGet<MusicChart>(`/v1/charts/${chartId.data}`);
    if (!result.ok) return dataApiFailResponse(result, "지금은 차트를 불러올 수 없어요. 잠시 후 다시 시도해 주세요.");
    return NextResponse.json(result.data);
  },
});
