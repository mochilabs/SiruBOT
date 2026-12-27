import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestSecurity } from "@/lib/data-api/security";
import { getTurnstileEnv } from "@/lib/env";
import { READ_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
	role: "manage",
	rate: READ_RATE,
	key: "security-status",
	handler: async ({ guildId }) => {
		const result = await requestSecurity({ guildId, op: "status" });
		if (!result.ok) return NextResponse.json({ error: result.error ?? "봇 권한을 확인하지 못했어요." }, { status: result.httpStatus });
		return NextResponse.json({ ...result.status, turnstile: getTurnstileEnv() !== null });
	},
});
