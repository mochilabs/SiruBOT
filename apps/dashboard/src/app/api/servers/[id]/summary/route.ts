import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { READ_RATE } from "@/lib/rate-limit";
import { buildServerSummary } from "@/lib/server-summary";

export const GET = createGuildApiHandler({
	role: "manage",
	rate: READ_RATE,
	key: "summary-get",
	handler: async ({ guildId }) =>
		NextResponse.json(await buildServerSummary(guildId), {
			headers: { "Cache-Control": "no-store" },
		}),
});
