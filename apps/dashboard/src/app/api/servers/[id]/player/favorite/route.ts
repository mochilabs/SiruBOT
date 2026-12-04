import { NextResponse } from "next/server";
import { advisoryXactLock } from "@sirubot/utils/advisoryLock";
import { playerWebPlayUriSchema } from "@sirubot/utils/playerWeb";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import { FAVORITES_PLAYLIST_NAME, MAX_TRACKS_PER_PLAYLIST } from "@/lib/playlist-constants";
import { ensureUserAndFavorites } from "@/lib/playlist-favorites";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

const favoriteSchema = z.object({ uri: playerWebPlayUriSchema });

export interface PlayerFavoriteState {
  trackId: string | null;
  favorite: boolean;
}

export const GET = createGuildApiHandler({
  role: "member",
  rate: READ_RATE,
  key: "player-favorite-get",
  handler: async ({ request, authz }) => {
    const uri = playerWebPlayUriSchema.safeParse(new URL(request.url).searchParams.get("uri"));
    if (!uri.success) {
      return NextResponse.json({ error: "곡 주소가 올바르지 않아요." }, { status: 400 });
    }
    try {
      const track = await db.track.findFirst({ where: { url: uri.data }, select: { id: true } });
      if (!track) return NextResponse.json<PlayerFavoriteState>({ trackId: null, favorite: false });
      const item = await db.playlistTrack.findFirst({
        where: { trackId: track.id, playlist: { userId: authz.userId, name: FAVORITES_PLAYLIST_NAME } },
        select: { id: true },
      });
      return NextResponse.json<PlayerFavoriteState>({ trackId: track.id, favorite: item !== null });
    } catch (error) {
      console.error("Failed to read player favorite:", error);
      return NextResponse.json({ error: "즐겨찾기 상태를 불러오지 못했어요." }, { status: 500 });
    }
  },
});

export const POST = createGuildApiHandler({
  role: "member",
  rate: WRITE_RATE,
  key: "player-favorite",
  schema: favoriteSchema,
  invalidMessage: "추가할 곡 정보가 올바르지 않아요.",
  handler: async ({ authz, data }) => {
    try {
      const track = await db.track.findFirst({ where: { url: data.uri } });
      if (!track) {
        return NextResponse.json(
          { error: "아직 곡 정보가 저장되지 않았어요. 잠시 후 다시 시도해 주세요." },
          { status: 404 },
        );
      }

      const playlist = await ensureUserAndFavorites(authz.userId);

      const added = await db.$transaction(async (tx) => {
        await advisoryXactLock(tx, `playlist:${playlist.id}`);

        const existing = await tx.playlistTrack.findFirst({
          where: { playlistId: playlist.id, trackId: track.id },
        });
        if (existing) return "exists" as const;

        const count = await tx.playlistTrack.count({ where: { playlistId: playlist.id } });
        if (count >= MAX_TRACKS_PER_PLAYLIST) return "full" as const;

        const max = await tx.playlistTrack.aggregate({
          where: { playlistId: playlist.id },
          _max: { position: true },
        });
        await tx.playlistTrack.create({
          data: {
            playlistId: playlist.id,
            trackId: track.id,
            position: (max._max.position ?? -1) + 1,
          },
        });
        return "added" as const;
      });

      if (added === "exists") {
        return NextResponse.json(
          { error: "이미 즐겨찾기에 추가된 곡이에요.", alreadyAdded: true },
          { status: 409 },
        );
      }
      if (added === "full") {
        return NextResponse.json(
          { error: `즐겨찾기에는 곡을 최대 ${MAX_TRACKS_PER_PLAYLIST.toLocaleString()}개까지 담을 수 있어요.` },
          { status: 400 },
        );
      }

      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Failed to add player favorite:", error);
      return NextResponse.json(
        { error: "즐겨찾기 추가에 실패했어요." },
        { status: 500 },
      );
    }
  },
});
