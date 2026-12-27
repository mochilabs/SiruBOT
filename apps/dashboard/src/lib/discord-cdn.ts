export function discordGuildIconUrl(guildId: string, iconHash: string, size = 128): string {
	return `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.webp?size=${size}`;
}

const pictureUrl = (kind: "banners" | "splashes", guildId: string, hash: string): string =>
	`https://cdn.discordapp.com/${kind}/${guildId}/${hash}.webp?size=1024`;

export const discordGuildBannerUrl = (guildId: string, hash: string): string => pictureUrl("banners", guildId, hash);

/** The invite background. */
export const discordGuildSplashUrl = (guildId: string, hash: string): string => pictureUrl("splashes", guildId, hash);

/** Opens the server in the Discord app, or on the web without it. */
export const discordGuildUrl = (guildId: string): string => `https://discord.com/channels/${guildId}`;

export function discordAvatarUrl(url: string, size = 64): string {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return url;
	}
	if (parsed.hostname !== "cdn.discordapp.com" || parsed.searchParams.has("size")) return url;
	parsed.searchParams.set("size", String(size));
	return parsed.toString();
}
