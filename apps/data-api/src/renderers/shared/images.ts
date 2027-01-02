// SSRF allowlist: Discord CDN and the artwork hosts of YouTube, Spotify and SoundCloud only.
const IMAGE_ALLOW_HOSTS = new Set([
	'cdn.discordapp.com',
	'media.discordapp.net',
	'i.ytimg.com',
	'img.youtube.com',
	'yt3.ggpht.com',
	'i.scdn.co',
	'i1.sndcdn.com'
]);

export function isAllowedImageUrl(url: string): boolean {
	try {
		const u = new URL(url);
		if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
		return IMAGE_ALLOW_HOSTS.has(u.hostname.toLowerCase());
	} catch {
		return false;
	}
}
