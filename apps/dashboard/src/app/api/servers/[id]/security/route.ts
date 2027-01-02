import { NextResponse } from "next/server";
import type { Prisma } from "@sirubot/prisma";
import { mergeSecurityMessages, readSecuritySettings, securityPatchSchema, securityProblem, VERIFY_SERVER_PICTURE } from "@sirubot/utils/security";

import { createGuildApiHandler } from "@/lib/api-handler";
import { rejectForeignChannel } from "@/lib/data-api/channel-ownership";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { requestSecurity } from "@/lib/data-api/security";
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
		const { messages, gatePage, ...fields } = data;
		const rejected = await rejectForeignChannel(guildId, fields.alertChannelId);
		if (rejected) return rejected;
		const current = readSecuritySettings(await db.securitySettings.findUnique({ where: { guildId } }));
		const problem = securityProblem({ ...current, ...fields });
		if (problem) return NextResponse.json({ error: problem }, { status: 400 });
		// The page shows the pictures to strangers, so they have to be ones this server uploaded.
		const urls = [...new Set([gatePage?.imageUrl, gatePage?.backgroundUrl])].filter((url) => url && url !== VERIFY_SERVER_PICTURE) as string[];
		if (urls.length > 0) {
			const owned = await db.guildAsset.findMany({ where: { guildId, url: { in: urls } }, select: { url: true } });
			if (urls.some((url) => !owned.some((asset) => asset.url === url))) {
				return NextResponse.json({ error: "이 서버의 에셋 보관함에 있는 이미지만 쓸 수 있어요." }, { status: 400 });
			}
		}

		const update = {
			...fields,
			...(gatePage ? { gatePage: gatePage as Prisma.InputJsonValue } : {}),
			...(messages ? { messages: mergeSecurityMessages(current.messages, messages) as Prisma.InputJsonValue } : {}),
		};
		await db.guild.upsert({ where: { id: guildId }, create: { id: guildId }, update: {} });
		const row = await db.securitySettings.upsert({ where: { guildId }, create: { guildId, ...update }, update });

		const warn = (error: unknown) => console.warn(`Failed to notify security settings change (guild ${guildId}):`, error);
		notifyGuildSettingsChanged(guildId).catch(warn);
		// These messages are already posted, so the bot edits them.
		const warningChanged = current.trapChannelId && (fields.trapAction || messages?.trapWarning !== undefined);
		if (warningChanged || (current.gateChannelId && messages?.gate !== undefined)) {
			requestSecurity({ guildId, op: "sync" }).catch(warn);
		}
		return NextResponse.json(readSecuritySettings(row));
	},
});
