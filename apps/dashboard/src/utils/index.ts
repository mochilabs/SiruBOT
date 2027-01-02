import { type OnboardingIntentId, sanitizeIntents } from "@sirubot/utils/onboarding";

const STATE_NONCE_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export const DISCORD_LOGIN_SCOPE = "identify guilds";
export const BOT_INVITE_SCOPE = "bot applications.commands";
export const BOT_INVITE_PERMISSIONS = "274914929984";

export function createInviteNonce(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function buildInviteState(nonce: string, intents: readonly OnboardingIntentId[] = []): string {
	return `${nonce}.${intents.join(",")}`;
}

export function parseInviteState(state: string | null | undefined): { nonce: string; intents: OnboardingIntentId[] } | null {
	if (!state) return null;
	const dot = state.indexOf(".");
	const nonce = dot === -1 ? state : state.slice(0, dot);
	if (!STATE_NONCE_PATTERN.test(nonce)) return null;
	return { nonce, intents: sanitizeIntents(dot === -1 ? "" : state.slice(dot + 1)) };
}

export function inviteRedirectUri(): string {
	const base = process.env.NEXT_PUBLIC_APP_URL || (typeof window !== "undefined" ? window.location.origin : "http://localhost:3000");
	return `${base}/invite/redirect`;
}

export function buildInviteUrl({ guildId, intents, state }: { guildId?: string; intents?: readonly OnboardingIntentId[]; state?: string } = {}) {
	const clientId = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID;
	const inviteState = state ?? buildInviteState(createInviteNonce(), intents);
	const base = `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=${BOT_INVITE_PERMISSIONS}&scope=${encodeURIComponent(BOT_INVITE_SCOPE)}&redirect_uri=${encodeURIComponent(inviteRedirectUri())}&response_type=code&state=${encodeURIComponent(inviteState)}`;
	return guildId ? `${base}&guild_id=${guildId}&disable_guild_select=true` : base;
}

const SOURCE_LABELS: Record<string, string> = {
	"youtube-file-cache": "YouTube",
	youtube: "YouTube",
	youtubemusic: "YouTube Music",
	"youtube-music": "YouTube Music",
	spotify: "Spotify",
	soundcloud: "SoundCloud",
};

export function prettySourceName(sourceName: string) {
	return SOURCE_LABELS[sourceName.toLowerCase().trim()] ?? sourceName;
}
