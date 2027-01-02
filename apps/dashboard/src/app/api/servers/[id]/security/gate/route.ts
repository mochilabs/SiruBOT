import { NextResponse } from "next/server";
import { readSecuritySettings, securityGateActionSchema } from "@sirubot/utils/security";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestSecurity } from "@/lib/data-api/security";
import { db } from "@/lib/db";
import { HEAVY_WRITE_RATE } from "@/lib/rate-limit";

export const POST = createGuildApiHandler({
	role: "manage",
	rate: HEAVY_WRITE_RATE,
	key: "security-gate",
	schema: securityGateActionSchema,
	handler: async ({ guildId, data }) => {
		const result = await requestSecurity({ guildId, ...data });
		if (!result.ok) {
			return NextResponse.json({ error: result.error ?? "인증 설정을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: result.httpStatus });
		}
		return NextResponse.json(readSecuritySettings(await db.securitySettings.findUnique({ where: { guildId } })));
	},
});
