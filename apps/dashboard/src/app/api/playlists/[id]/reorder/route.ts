import { NextResponse } from "next/server";
import { advisoryXactLock } from "@sirubot/utils/advisoryLock";
import { shiftPlaylistPositions } from "@sirubot/utils/playlistPositions";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import { WRITE_RATE } from "@/lib/rate-limit";

const reorderSchema = z.object({
  sourceIndex: z
    .number()
    .int("순서는 정수로 입력해 주세요.")
    .min(0, "순서는 0 이상이어야 해요."),
  destinationIndex: z
    .number()
    .int("순서는 정수로 입력해 주세요.")
    .min(0, "순서는 0 이상이어야 해요."),
});

export const POST = createGuildApiHandler({
  role: "user",
  rate: WRITE_RATE,
  key: "playlist-reorder",
  handler: async ({ authz, params, request }) => {
    const playlistId = params.id;
    const userId = authz.userId;

    // 소유 검증이 본문 파싱보다 먼저예요 — 그래서 본문은 래퍼 schema 대신 여기서 검증해요.
    const playlist = await db.playlist.findFirst({
      where: { id: playlistId, userId },
    });

    if (!playlist) {
      return NextResponse.json(
        { error: "플레이리스트를 찾을 수 없어요." },
        { status: 404 },
      );
    }

    const parsed = reorderSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: "이동 경로 정보가 올바르지 않아요." },
        { status: 400 },
      );
    }

    const { sourceIndex, destinationIndex } = parsed.data;

    if (sourceIndex === destinationIndex) {
      return NextResponse.json({ success: true });
    }

    const result = await db.$transaction(async (tx) => {
      await advisoryXactLock(tx, `playlist:${playlistId}`);
      const target = await tx.playlistTrack.findFirst({ where: { playlistId, position: sourceIndex } });
      if (!target) return "missing" as const;

      // destinationIndex에 상한이 없으면 목록 끝을 넘긴 position으로 빈틈이 생겨요
      const trackCount = await tx.playlistTrack.count({ where: { playlistId } });
      if (destinationIndex >= trackCount) return "out-of-range" as const;

      await tx.playlistTrack.update({ where: { id: target.id }, data: { position: -1 } });
      if (sourceIndex < destinationIndex) {
        await shiftPlaylistPositions(tx, playlistId, { from: sourceIndex + 1, to: destinationIndex }, -1);
      } else {
        await shiftPlaylistPositions(tx, playlistId, { from: destinationIndex, to: sourceIndex - 1 }, 1);
      }
      await tx.playlistTrack.update({ where: { id: target.id }, data: { position: destinationIndex } });
      return "moved" as const;
    });

    if (result === "missing") {
      return NextResponse.json(
        { error: "해당 위치의 곡을 찾을 수 없어요." },
        { status: 404 },
      );
    }
    if (result === "out-of-range") {
      return NextResponse.json(
        { error: "이동 경로 정보가 올바르지 않아요." },
        { status: 400 },
      );
    }

    return NextResponse.json({ success: true });
  },
});
