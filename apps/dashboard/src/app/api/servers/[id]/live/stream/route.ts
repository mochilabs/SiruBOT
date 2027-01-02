import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { openDataApiStream } from "@/lib/data-api/client";

const MAX_STREAMS_PER_USER = 3;
// Per server instance; it only needs to bound abuse, not be exact across replicas.
const activeStreams = new Map<string, number>();

function releaseStream(userId: string): void {
	const count = (activeStreams.get(userId) ?? 1) - 1;
	if (count > 0) activeStreams.set(userId, count);
	else activeStreams.delete(userId);
}

// 장기 SSE 연결이라 rate limit을 의도적으로 면제해요. 대신 동시 연결 수를 제한해요.
export const GET = createGuildApiHandler({
  role: "member",
  rate: null,
  handler: async ({ guildId, authz }) => {
    const userId = authz.userId;
    const active = activeStreams.get(userId) ?? 0;
    if (active >= MAX_STREAMS_PER_USER) {
      return NextResponse.json(
        { error: "실시간 스트림을 너무 많이 열었어요. 기존 창을 닫고 다시 시도해 주세요." },
        { status: 429 },
      );
    }
    activeStreams.set(userId, active + 1);

    const upstream = await openDataApiStream(`/v1/player/${guildId}/stream`).catch(() => null);
    const source = upstream?.body;
    if (!source) {
      releaseStream(userId);
      return NextResponse.json(
        { error: "실시간 상태 스트림에 연결하지 못했어요." },
        { status: 502 },
      );
    }

    const reader = source.getReader();
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      releaseStream(userId);
    };
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            release();
            controller.close();
            return;
          }
          controller.enqueue(value);
        } catch (error) {
          release();
          controller.error(error);
        }
      },
      cancel(reason) {
        release();
        return reader.cancel(reason);
      },
    });

    return new Response(body, {
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      },
    });
  },
});
