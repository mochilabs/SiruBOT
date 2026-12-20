import { NextResponse } from "next/server";
import { PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS } from "@sirubot/utils/playerWeb";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestPlayerPlayPlaylist } from "@/lib/data-api/player-web";
import { WRITE_RATE } from "@/lib/rate-limit";

const playPlaylistSchema = z.object({
  playlistId: z.string().uuid(),
  trackIds: z.array(z.string().min(1).max(64)).min(1).max(PLAYER_WEB_MAX_PLAYLIST_PLAY_TRACKS).optional(),
});

export const POST = createGuildApiHandler({
  role: "member",
  rate: WRITE_RATE,
  key: "player-play-playlist",
  schema: playPlaylistSchema,
  invalidMessage: "재생할 플레이리스트나 곡 선택이 올바르지 않아요.",
  handler: async ({ guildId, authz, data }) => {
    const result = await requestPlayerPlayPlaylist(guildId, authz.userId, data.playlistId, data.trackIds);
    if (!result.ok) {
      return NextResponse.json({ error: result.error ?? "플레이리스트를 재생하지 못했어요." }, { status: result.status });
    }
    return NextResponse.json({ ok: true, play: result.play });
  },
});
