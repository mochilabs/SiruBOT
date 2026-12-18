import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { fetchDataApi } from "@/lib/data-api/client";
import type { DataApiStatus } from "@/lib/data-api/types";
import { READ_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
  role: "admin",
  rate: READ_RATE,
  key: "data-api-get",
  handler: async () => {
    const data = await fetchDataApi<DataApiStatus>("/v1/status");
    if (!data)
      return NextResponse.json({ error: "데이터 게이트웨이 상태 불러오기 실패" }, { status: 502 });
    return NextResponse.json(data);
  },
});
