import { NextResponse } from "next/server";
import { PLAYLIST_COVER_SCAN, playlistCovers } from "@sirubot/utils/playlistCover";

import { playlistMetadataSchema } from "@/app/api/_shared/validation";
import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import {
  FAVORITES_PLAYLIST_NAME,
  MAX_PLAYLISTS_PER_USER,
} from "@/lib/playlist-constants";
import { ensureUserAndFavorites } from "@/lib/playlist-favorites";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
  role: "user",
  rate: READ_RATE,
  key: "playlists-get",
  handler: async ({ authz }) => {
    const userId = authz.userId;
    await ensureUserAndFavorites(userId);

    const playlists = await db.playlist.findMany({
      where: { userId },
      include: {
        _count: {
          select: { tracks: true },
        },
        tracks: {
          select: { track: { select: { thumbnail: true } } },
          orderBy: { position: "asc" },
          take: PLAYLIST_COVER_SCAN,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      playlists: playlists.map(({ tracks, ...playlist }) => ({
        ...playlist,
        covers: playlistCovers(tracks.map(({ track }) => track.thumbnail)),
      })),
    });
  },
});

export const POST = createGuildApiHandler({
  role: "user",
  rate: WRITE_RATE,
  key: "playlists-post",
  schema: playlistMetadataSchema,
  handler: async ({ authz, data }) => {
    try {
      const userId = authz.userId;
      await ensureUserAndFavorites(userId);

      const name = data.name;
      const description = data.description;

      if (name === FAVORITES_PLAYLIST_NAME) {
        return NextResponse.json(
          {
            error:
              '"즐겨찾기" 이름의 플레이리스트는 추가로 생성할 수 없어요.',
          },
          { status: 400 },
        );
      }

      // Same advisory-lock key as the bot's PlaylistService.createPlaylist, so both processes serialize.
      const outcome = await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`playlist-create:${userId}:${name}`}))`;
        const playlistCount = await tx.playlist.count({ where: { userId } });
        if (playlistCount >= MAX_PLAYLISTS_PER_USER) return { kind: "limit" as const };
        const existing = await tx.playlist.findFirst({ where: { userId, name } });
        if (existing) return { kind: "duplicate" as const };
        return { kind: "created" as const, playlist: await tx.playlist.create({ data: { userId, name, description } }) };
      });

      if (outcome.kind === "limit") {
        return NextResponse.json(
          { error: `플레이리스트는 최대 ${MAX_PLAYLISTS_PER_USER}개까지 생성할 수 있어요.` },
          { status: 400 },
        );
      }
      if (outcome.kind === "duplicate") {
        return NextResponse.json({ error: "이미 같은 이름의 플레이리스트가 있어요." }, { status: 400 });
      }

      return NextResponse.json({ playlist: outcome.playlist });
    } catch (error) {
      // The unique index is the final guard if two requests race past the advisory lock.
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        return NextResponse.json({ error: "이미 같은 이름의 플레이리스트가 있어요." }, { status: 400 });
      }
      throw error;
    }
  },
});
