import { NextResponse } from "next/server";
import type { Prisma } from "@sirubot/prisma";
import { mergeSecurityMessages, readSecuritySettings, securityPatchSchema } from "@sirubot/utils/security";

import { createGuildApiHandler } from "@/lib/api-handler";
import { rejectForeignChannel } from "@/lib/data-api/channel-ownership";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { requestSecurityTrap } from "@/lib/data-api/security";
import { db } from "@/lib/db";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

export const GET = createGuildApiHandler({
	role: "manage",
	rate: READ_RATE,
	key: "security-get",
	handler: async ({ guildId }) => NextResponse.json(readSecuritySettings(await db.securitySettings.findUnique({ where: { guildId } }))),
});

export const PUT = createGuildApiHandler({
	role: "manage",
	rate: WRITE_RATE,
	key: "security-put",
	schema: securityPatchSchema,
	handler: async ({ guildId, data }) => {
		const { messages, ...fields } = data;
		const rejected = await rejectForeignChannel(guildId, fields.alertChannelId);
		if (rejected) return rejected;
		const current = readSecuritySettings(await db.securitySettings.findUnique({ where: { guildId } }));
		if (fields.alertChannelId && fields.alertChannelId === current.trapChannelId) {
			return NextResponse.json({ error: "함정 채널은 알림 채널로 쓸 수 없어요." }, { status: 400 });
		}

		const update = {
			...fields,
			...(messages ? { messages: mergeSecurityMessages(current.messages, messages) as Prisma.InputJsonValue } : {}),
		};
		await db.guild.upsert({ where: { id: guildId }, create: { id: guildId }, update: {} });
		const row = await db.securitySettings.upsert({ where: { guildId }, create: { guildId, ...update }, update });

		const warn = (error: unknown) => console.warn(`Failed to notify security settings change (guild ${guildId}):`, error);
		notifyGuildSettingsChanged(guildId).catch(warn);
		// The warning in the trap channel shows the action and may be rewritten, so the bot edits it.
		if (current.trapChannelId && (fields.trapAction || messages?.trapWarning !== undefined)) {
			requestSecurityTrap({ guildId, op: "sync" }).catch(warn);
		}
		return NextResponse.json(readSecuritySettings(row));
	},
});
