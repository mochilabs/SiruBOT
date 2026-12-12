import { NextResponse } from "next/server";
import { advisoryXactLock } from "@sirubot/utils/advisoryLock";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { db } from "@/lib/db";
import {
  FAVORITES_PLAYLIST_NAME,
  MAX_TRACKS_PER_PLAYLIST,
} from "@/lib/playlist-constants";
import { WRITE_RATE } from "@/lib/rate-limit";
import { extractYoutubeVideoId } from "@/lib/youtube-url";

import { cleanYoutubeTitle } from "./clean-title";

const NOEMBED_TIMEOUT_MS = 10_000;

const removeTracksSchema = z.object({
  playlistTrackIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_TRACKS_PER_PLAYLIST),
});

const addTrackSchema = z
  .object({
    trackId: z.string().trim().min(1).max(64).optional(),
    youtubeUrl: z.string().trim().min(1).optional(),
  })
  .refine((body) => body.trackId !== undefined || body.youtubeUrl !== undefined);

export const POST = createGuildApiHandler({
  role: "user",
  rate: WRITE_RATE,
  key: "playlist-tracks-post",
  handler: async ({ authz, params, request }) => {
    const playlistId = params.id;
    const userId = authz.userId;

    try {
      // 소유·개수 상한 검증이 본문 파싱보다 먼저예요 — 그래서 본문은 래퍼 schema 대신 여기서 검증해요.
      const playlist = await db.playlist.findFirst({
        where: { id: playlistId, userId },
      });

      if (!playlist) {
        return NextResponse.json(
          { error: "플레이리스트를 찾을 수 없어요." },
          { status: 404 },
        );
      }

      const trackCount = await db.playlistTrack.count({
        where: { playlistId },
      });
      if (trackCount >= MAX_TRACKS_PER_PLAYLIST) {
        return NextResponse.json(
          {
            error: `플레이리스트에 곡은 최대 ${MAX_TRACKS_PER_PLAYLIST.toLocaleString()}개까지 추가할 수 있어요.`,
          },
          { status: 400 },
        );
      }

      const parsed = addTrackSchema.safeParse(
        await request.json().catch(() => null),
      );
      if (!parsed.success) {
        return NextResponse.json(
          { error: "추가할 곡의 정보가 올바르지 않아요." },
          { status: 400 },
        );
      }

      const { trackId, youtubeUrl } = parsed.data;

      if (trackId) {
        const track = await db.track.findUnique({ where: { id: trackId } });
        if (!track) {
          return NextResponse.json(
            { error: "곡을 찾을 수 없어요." },
            { status: 404 },
          );
        }
      }

      let finalTrackId = trackId;

      if (!finalTrackId && youtubeUrl) {
        const videoId = extractYoutubeVideoId(youtubeUrl);

        if (!videoId) {
          return NextResponse.json(
            { error: "올바르지 않은 유튜브 주소예요." },
            { status: 400 },
          );
        }

        let title = "제목 없음";
        let artist = "아티스트 없음";
        let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        // noembed가 실제 메타데이터를 돌려준 경우에만 기존 곡을 갱신해요 (기본값이 봇이 저장한 정상 값을 덮어쓰지 않게)
        let fetchedMetadata = false;

        try {
          const res = await fetch(
            `https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`,
            { signal: AbortSignal.timeout(NOEMBED_TIMEOUT_MS) },
          );
          if (res.ok) {
            const json = await res.json();
            if (json && !json.error) {
              title = json.title || title;
              artist = json.author_name || artist;
              thumbnail = json.thumbnail_url || thumbnail;
              fetchedMetadata = true;
            }
          }
        } catch (err) {
          console.warn("Failed to fetch noembed metadata, using defaults:", err);
        }

        title = cleanYoutubeTitle(title);

        const track = await db.track.upsert({
          where: { id: videoId },
          create: {
            id: videoId,
            title,
            artist,
            duration: 0,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            source: "youtube",
            thumbnail,
          },
          update: fetchedMetadata ? { title, artist, thumbnail } : {},
        });

        finalTrackId = track.id;
      }

      if (!finalTrackId) {
        return NextResponse.json(
          { error: "추가할 곡의 정보가 올바르지 않아요." },
          { status: 400 },
        );
      }

      const trackIdToAdd = finalTrackId;
      const added = await db.$transaction(async (tx) => {
        // Serializes concurrent adds so the cap and the next position are read and written together.
        await advisoryXactLock(tx, `playlist:${playlistId}`);
        if (playlist.name === FAVORITES_PLAYLIST_NAME) {
          const existing = await tx.playlistTrack.findFirst({
            where: { playlistId, trackId: trackIdToAdd },
          });
          if (existing) return "duplicate" as const;
        }
        const count = await tx.playlistTrack.count({ where: { playlistId } });
        if (count >= MAX_TRACKS_PER_PLAYLIST) return "full" as const;

        const maxPositionResult = await tx.playlistTrack.aggregate({
          where: { playlistId },
          _max: { position: true },
        });
        return tx.playlistTrack.create({
          data: {
            playlistId,
            trackId: trackIdToAdd,
            position: (maxPositionResult._max.position ?? -1) + 1,
          },
          include: { track: true },
        });
      });

      if (added === "duplicate") {
        return NextResponse.json(
          { error: "이미 즐겨찾기에 추가된 곡이에요." },
          { status: 400 },
        );
      }
      if (added === "full") {
        return NextResponse.json(
          {
            error: `플레이리스트에 곡은 최대 ${MAX_TRACKS_PER_PLAYLIST.toLocaleString()}개까지 추가할 수 있어요.`,
          },
          { status: 400 },
        );
      }
      const playlistTrack = added;

      return NextResponse.json({ playlistTrack });
    } catch (error) {
      console.error("Failed to add track:", error);
      return NextResponse.json(
        { error: "곡을 플레이리스트에 추가하지 못했어요." },
        { status: 500 },
      );
    }
  },
});

async function removeTracks(playlistId: string, userId: string, request: Request) {
  try {
    const playlist = await db.playlist.findFirst({ where: { id: playlistId, userId } });
    if (!playlist) {
      return NextResponse.json({ error: "플레이리스트를 찾을 수 없어요." }, { status: 404 });
    }

    const parsed = removeTracksSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "삭제할 곡을 골라 주세요." }, { status: 400 });
    }

    const removed = await db.$transaction(
      async (tx) => {
        await advisoryXactLock(tx, `playlist:${playlistId}`);
        const { count } = await tx.playlistTrack.deleteMany({
          where: { playlistId, id: { in: parsed.data.playlistTrackIds } },
        });
        const rest = await tx.playlistTrack.findMany({
          where: { playlistId },
          orderBy: { position: "asc" },
          select: { id: true, position: true },
        });
        // Ascending order keeps every target position free under the (playlistId, position) unique key.
        for (const [position, row] of rest.entries()) {
          if (row.position !== position) {
            await tx.playlistTrack.update({ where: { id: row.id }, data: { position } });
          }
        }
        return count;
      },
      { timeout: 30_000 },
    );

    return NextResponse.json({ success: true, removed });
  } catch (error) {
    console.error("Failed to delete tracks from playlist:", error);
    return NextResponse.json({ error: "곡 삭제에 실패했어요." }, { status: 500 });
  }
}

export const DELETE = createGuildApiHandler({
  role: "user",
  rate: WRITE_RATE,
  key: "playlist-tracks-delete",
  handler: async ({ authz, params, request }) => {
    const playlistId = params.id;
    const userId = authz.userId;
    const { searchParams } = new URL(request.url);
    const positionStr = searchParams.get("position");

    if (positionStr === null && request.headers.get("content-type")?.includes("application/json")) {
      return removeTracks(playlistId, userId, request);
    }

    if (positionStr === null) {
      return NextResponse.json(
        { error: "삭제할 곡의 순서가 지정되지 않았어요." },
        { status: 400 },
      );
    }

    // Number() rejects trailing garbage ("1abc" would become 1 with parseInt).
    const position = Number(positionStr);

    if (!Number.isInteger(position) || position < 0) {
      return NextResponse.json(
        { error: "삭제할 곡의 순서가 유효하지 않아요." },
        { status: 400 },
      );
    }

    try {
      const playlist = await db.playlist.findFirst({
        where: { id: playlistId, userId },
      });

      if (!playlist) {
        return NextResponse.json(
          { error: "플레이리스트를 찾을 수 없어요." },
          { status: 404 },
        );
      }

      const playlistTrack = await db.playlistTrack.findFirst({
        where: { playlistId, position },
      });

      if (!playlistTrack) {
        return NextResponse.json(
          { error: "해당 순서의 곡을 찾을 수 없어요." },
          { status: 404 },
        );
      }

      await db.$transaction([
        db.playlistTrack.delete({
          where: { id: playlistTrack.id },
        }),
        db.playlistTrack.updateMany({
          where: {
            playlistId,
            position: { gt: position },
          },
          data: { position: { decrement: 1 } },
        }),
      ]);

      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Failed to delete track from playlist:", error);
      return NextResponse.json(
        { error: "곡 삭제에 실패했어요." },
        { status: 500 },
      );
    }
  },
});
