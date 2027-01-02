import { readSecuritySettings, type VerifyPage } from "@sirubot/utils/security";
import { createHash } from "node:crypto";

import { db } from "@/lib/db";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface VerifySessionInfo {
	id: string;
	guildId: string;
	userId: string;
	guildName: string;
	guildIcon: string | null;
	guildBanner: string | null;
	guildSplash: string | null;
	memberName: string | null;
	memberHandle: string | null;
	memberAvatar: string | null;
	usable: boolean;
	page: VerifyPage;
}

/** The database only knows the hash, so a leaked row opens nothing. */
export const verifySessionId = (token: string): string | null =>
	TOKEN_PATTERN.test(token) ? createHash("sha256").update(token).digest("hex") : null;

export async function readVerifySession(token: string): Promise<VerifySessionInfo | null> {
	const id = verifySessionId(token);
	const row = id && (await db.verifySession.findUnique({ where: { id } }));
	if (!row) return null;
	const settings = readSecuritySettings(await db.securitySettings.findUnique({ where: { guildId: row.guildId } }));
	return {
		id: row.id,
		guildId: row.guildId,
		userId: row.userId,
		guildName: row.guildName,
		guildIcon: row.guildIcon,
		guildBanner: row.guildBanner,
		guildSplash: row.guildSplash,
		memberName: row.memberName,
		memberHandle: row.memberHandle,
		memberAvatar: row.memberAvatar,
		usable: !row.usedAt && row.expiresAt.getTime() > Date.now() && settings.gateChannelId !== null,
		page: settings.gatePage,
	};
}

/** True for exactly one caller, however often the button is pressed. */
export async function claimVerifySession(id: string): Promise<boolean> {
	const { count } = await db.verifySession.updateMany({ where: { id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
	return count === 1;
}

export async function releaseVerifySession(id: string): Promise<void> {
	await db.verifySession.updateMany({ where: { id }, data: { usedAt: null } });
}
