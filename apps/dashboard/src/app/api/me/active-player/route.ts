import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { fetchActivePlayerGuilds, fetchPlayerVoiceContext } from "@/lib/data-api/player-web";
import { resolveUserGuildIds } from "@/lib/guild-permissions";
import { READ_RATE } from "@/lib/rate-limit";
import { getSessionAccessToken } from "@/lib/session-token";

export interface ActivePlayer {
	/** The guild where the user is in the bot's voice channel while it plays. */
	guildId: string | null;
	/** Playing guilds where the user is known to be outside the bot's voice channel. */
	leftGuildIds: string[];
}

const MAX_CHECKED_GUILDS = 5;
const MAX_LOOKUP_GUILDS = 200;

// The guild list comes from the session only; nothing from the request picks which guilds are looked at.
export const GET = createGuildApiHandler({
	role: "user",
	rate: READ_RATE,
	key: "active-player",
	handler: async ({ authz }) => {
		const accessToken = await getSessionAccessToken();
		const guildIds = accessToken ? await resolveUserGuildIds(accessToken, authz.userId) : null;
		const active = guildIds?.length ? await fetchActivePlayerGuilds(guildIds.slice(0, MAX_LOOKUP_GUILDS)) : guildIds;
		if (!active) return NextResponse.json({ error: "재생 중인 서버를 확인하지 못했어요." }, { status: 502 });

		const checked = await Promise.all(
			active.slice(0, MAX_CHECKED_GUILDS).map(async (guildId) => ({ guildId, voice: (await fetchPlayerVoiceContext(guildId, authz.userId)).voice })),
		);
		// A bot that does not report sharesBotVoice leaves the answer unknown: neither shown nor left.
		const body: ActivePlayer = {
			guildId: checked.find(({ voice }) => voice?.inVoice && voice.sharesBotVoice === true)?.guildId ?? null,
			leftGuildIds: checked.filter(({ voice }) => voice && (!voice.inVoice || voice.sharesBotVoice === false)).map(({ guildId }) => guildId),
		};
		return NextResponse.json(body);
	},
});
