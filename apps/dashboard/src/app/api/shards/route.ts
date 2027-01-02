import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { guardRateLimit, publicReadLimit, rateKey } from "@/lib/rate-limit";
import { fetchShards, toPublicShardsSummary } from "@/lib/shard-api";

export async function GET(request: Request) {
  const session = await auth();
  const limit = publicReadLimit(session?.user?.id, request.headers);

  const limited = await guardRateLimit(rateKey("shards-get", limit.subject), limit.rule);
  if (limited) return limited;

  try {
    const data = await fetchShards();
    if (!data)
      return NextResponse.json({ error: "샤드 정보를 불러오지 못했어요." }, { status: 500 });
    return NextResponse.json(toPublicShardsSummary(data));
  } catch (error) {
    console.error("Failed to fetch shards:", error);
    return NextResponse.json(
      { error: "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
}
