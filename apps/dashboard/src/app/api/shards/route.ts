import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { guardRateLimit, publicReadLimit, rateKey } from "@/lib/rate-limit";
import { fetchShards, toPublicShardsSummary } from "@/lib/shard-api";

export async function GET() {
  const session = await auth();
  const limit = publicReadLimit(session?.user?.id);

  const limited = await guardRateLimit(rateKey("shards-get", limit.subject), limit.rule);
  if (limited) return limited;

  try {
    const data = await fetchShards();
    if (!data)
      return NextResponse.json({ error: "샤드 정보 불러오기 실패" }, { status: 500 });
    return NextResponse.json(toPublicShardsSummary(data));
  } catch (error) {
    console.error("Failed to fetch shards:", error);
    return NextResponse.json(
      { error: "요청 처리 실패" },
      { status: 500 },
    );
  }
}
