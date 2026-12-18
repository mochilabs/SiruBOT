export function discordGuildIconUrl(guildId: string, iconHash: string, size = 128): string {
	return `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.webp?size=${size}`;
}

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
