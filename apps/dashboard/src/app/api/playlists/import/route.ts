import { NextResponse } from "next/server";
import {
	parsePlaylistLink,
	PLAYLIST_IMPORT_LINK_MAX_LENGTH,
	PLAYLIST_LINK_MESSAGES,
	type PlaylistImportResult,
} from "@sirubot/utils/playlistImport";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { dataApiFailResponse, dataApiUserMessage, forwardDataApiPost } from "@/lib/data-api/client";
import { HEAVY_WRITE_RATE } from "@/lib/rate-limit";

// Longer than data-api's own wait for the bot, so its answer always arrives first.
const IMPORT_TIMEOUT_MS = 50_000;
const FAILED_MESSAGE = "플레이리스트를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.";

const importSchema = z.object({
	link: z.string().trim().min(1).max(PLAYLIST_IMPORT_LINK_MAX_LENGTH),
	playlistId: z.string().uuid().optional(),
});

export const POST = createGuildApiHandler({
	role: "user",
	rate: HEAVY_WRITE_RATE,
	key: "playlists-import",
	schema: importSchema,
	invalidMessage: PLAYLIST_LINK_MESSAGES.invalid,
	handler: async ({ authz, data }) => {
		const parsed = parsePlaylistLink(data.link);
		if (!parsed.ok) return NextResponse.json({ error: PLAYLIST_LINK_MESSAGES[parsed.reason] }, { status: 400 });

		const response = await forwardDataApiPost<{ result: PlaylistImportResult }>(
			"/v1/internal/playlists/import",
			{ userId: authz.userId, link: parsed.link.url, ...(data.playlistId ? { playlistId: data.playlistId } : {}) },
			{ timeoutMs: IMPORT_TIMEOUT_MS },
		);
		if (!response.ok) {
			return dataApiFailResponse({ ...response, message: dataApiUserMessage(response.message, null) }, FAILED_MESSAGE);
		}
		return NextResponse.json({ result: response.data.result });
	},
});
