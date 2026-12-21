import { NextResponse } from "next/server";
import { sanitizeIntents } from "@sirubot/utils/onboarding";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { notifyOnboardingIntents } from "@/lib/data-api/onboarding";
import { db } from "@/lib/db";
import { isGuildInstalled } from "@/lib/guild-installed";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

const patchSchema = z.object({
	intents: z.array(z.string().max(32)).max(8).optional(),
	dismiss: z.literal(true).optional(),
});

export const GET = createGuildApiHandler({
	role: "manage",
	rate: READ_RATE,
	key: "onboarding-get",
	handler: async ({ guildId }) => {
		const [lifecycle, botPresent] = await Promise.all([
			db.guildLifecycle.findUnique({
				where: { guildId },
				select: { intents: true, checklistDismissedAt: true },
			}),
			isGuildInstalled(guildId),
		]);
		return NextResponse.json(
			{
				intents: sanitizeIntents(lifecycle?.intents),
				dismissed: Boolean(lifecycle?.checklistDismissedAt),
				botPresent,
			},
			{ headers: { "Cache-Control": "no-store" } },
		);
	},
});

export const PATCH = createGuildApiHandler({
	role: "manage",
	rate: WRITE_RATE,
	key: "onboarding-patch",
	schema: patchSchema,
	handler: async ({ guildId, data }) => {
		const now = new Date();
		// A row created here before the bot joins would make the bot's recordJoin treat the join as old and skip the welcome message.
		if (!(await isGuildInstalled(guildId))) {
			return NextResponse.json({ error: "시루가 아직 이 서버에 없어요. 초대한 뒤 다시 시도해 주세요." }, { status: 409 });
		}

		if (data.dismiss) {
			await db.guildLifecycle.upsert({
				where: { guildId },
				create: { guildId, joinedAt: now, joinCount: 1, checklistDismissedAt: now },
				update: { checklistDismissedAt: now },
			});
			return NextResponse.json({ ok: true });
		}

		if (!data.intents) {
			return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
		}

		const intents = sanitizeIntents(data.intents);
		await db.guildLifecycle.upsert({
			where: { guildId },
			create: { guildId, joinedAt: now, joinCount: 1, intents, intentsSetAt: now },
			update: { intents, intentsSetAt: now },
		});

		const notified = await notifyOnboardingIntents(guildId, intents);
		if (!notified) console.warn(`[onboarding] data-api에 가입 목적을 알리지 못했어요. guild=${guildId}`);

		return NextResponse.json({ intents });
	},
});
