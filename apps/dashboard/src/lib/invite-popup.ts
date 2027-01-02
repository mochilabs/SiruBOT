import { type OnboardingIntentId } from "@sirubot/utils/onboarding";

import { BOT_INVITE_PERMISSIONS, BOT_INVITE_SCOPE, buildInviteState, buildInviteUrl, createInviteNonce, DISCORD_LOGIN_SCOPE, parseInviteState } from "@/utils";

export const INVITE_NONCE_KEY = "sirubot:invite-nonce";
export const INVITE_NONCE_TTL_MS = 15 * 60 * 1000;
export const INVITE_MESSAGE_TYPE = "sirubot:invite";
export const INVITE_POPUP_NAME = "sirubot-invite";
export const GUILD_ID_PATTERN = /^\d{17,20}$/;

export interface InviteMessage {
	type: typeof INVITE_MESSAGE_TYPE;
	nonce: string;
	guildId: string | null;
	intents: OnboardingIntentId[];
	error: string | null;
}

export function onboardingPath(guildId: string, intents: readonly OnboardingIntentId[]): string {
	const query = intents.length > 0 ? `?for=${encodeURIComponent(intents.join(","))}` : "";
	return `/servers/${guildId}/onboarding${query}`;
}

export function inviteCompletePath(intents: readonly OnboardingIntentId[]): string {
	return intents.length > 0 ? `/invite/complete?for=${encodeURIComponent(intents.join(","))}` : "/invite/complete";
}

// 로그아웃 상태에서는 봇 초대를 로그인 OAuth에 실어 Discord 동의 한 번으로 둘 다 끝내요.
export function inviteSignInParams(guildId?: string): Record<string, string> {
	const params: Record<string, string> = { scope: `${DISCORD_LOGIN_SCOPE} ${BOT_INVITE_SCOPE}`, permissions: BOT_INVITE_PERMISSIONS };
	if (guildId && GUILD_ID_PATTERN.test(guildId)) {
		params.guild_id = guildId;
		params.disable_guild_select = "true";
	}
	return params;
}

export function readInvitedGuildId(account: object): string | null {
	const guild = "guild" in account ? account.guild : null;
	if (!guild || typeof guild !== "object" || !("id" in guild)) return null;
	return typeof guild.id === "string" && GUILD_ID_PATTERN.test(guild.id) ? guild.id : null;
}

export function storeInviteNonce(nonce: string, now = Date.now()): void {
	try {
		localStorage.setItem(INVITE_NONCE_KEY, JSON.stringify({ nonce, at: now }));
	} catch {
		// 저장소를 못 쓰는 브라우저에서는 새 탭 흐름의 nonce 검증이 안 되고 완료 화면만 보여요.
	}
}

export function readInviteNonce(now = Date.now()): string | null {
	try {
		const raw = localStorage.getItem(INVITE_NONCE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as { nonce?: unknown; at?: unknown };
		if (typeof parsed.nonce !== "string" || typeof parsed.at !== "number" || now - parsed.at > INVITE_NONCE_TTL_MS) return null;
		return parsed.nonce;
	} catch {
		return null;
	}
}

export function clearInviteNonce(): void {
	try {
		localStorage.removeItem(INVITE_NONCE_KEY);
	} catch {
		// 지우지 못해도 15분 뒤 만료돼요.
	}
}

export function prepareInvite({ guildId, intents = [] }: { guildId?: string; intents?: readonly OnboardingIntentId[] } = {}): { url: string; nonce: string } {
	const nonce = createInviteNonce();
	storeInviteNonce(nonce);
	return { url: buildInviteUrl({ guildId, state: buildInviteState(nonce, intents) }), nonce };
}

export function parseInviteMessage(
	event: { origin: string; source: unknown; data: unknown },
	ctx: { origin: string; popup: unknown; nonce: string },
): InviteMessage | null {
	if (event.origin !== ctx.origin || !ctx.popup || event.source !== ctx.popup) return null;
	const data = event.data as Partial<InviteMessage> | null;
	if (!data || typeof data !== "object" || data.type !== INVITE_MESSAGE_TYPE || data.nonce !== ctx.nonce) return null;
	const guildId = typeof data.guildId === "string" && GUILD_ID_PATTERN.test(data.guildId) ? data.guildId : null;
	const intents = Array.isArray(data.intents) ? parseInviteState(`${ctx.nonce}.${data.intents.join(",")}`)?.intents ?? [] : [];
	return { type: INVITE_MESSAGE_TYPE, nonce: ctx.nonce, guildId, intents, error: typeof data.error === "string" ? data.error : null };
}

export function popupFeatures(win: Pick<Window, "screenX" | "screenY" | "outerWidth" | "outerHeight">, width = 500, height = 800): string {
	const left = Math.max(0, Math.round(win.screenX + (win.outerWidth - width) / 2));
	const top = Math.max(0, Math.round(win.screenY + (win.outerHeight - height) / 2));
	return `popup,width=${width},height=${height},left=${left},top=${top}`;
}
