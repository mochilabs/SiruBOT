import { OG_IMAGES } from "@/lib/site-metadata";

export const DISCORD_EMBED_MAX_BYTES = 3000;
const ACCENT_COLOR = 0xf98aa0;
const LINK_BUTTON_STYLE = 5;

export interface DiscordEmbedButton {
	label: string;
	url: string;
}

export interface DiscordEmbedInput {
	title: string;
	description: string;
	url: string;
	imageUrl?: string;
	imageAlt?: string;
	buttons: DiscordEmbedButton[];
}

// NEXT_PUBLIC_APP_URL is inlined at build time; prefer request headers for the runtime domain.
export function getRequestOrigin(headers: { get(name: string): string | null }) {
	const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host");
	if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return getAppBaseUrl();
	// Assume https for non-local hosts even when a reverse proxy forwards http.
	const proto = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host) ? "http" : "https";
	return `${proto}://${host}`;
}

export function getAppBaseUrl() {
	return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

/** Kept short: the picture already carries the message, and the card fills a phone screen quickly. */
export function buildDiscordEmbed({ title, description, url, imageUrl, imageAlt, buttons }: DiscordEmbedInput) {
	const components: unknown[] = [{ type: 10, content: `### [${title}](${url})\n${description}` }];

	if (imageUrl) {
		components.push({ type: 12, items: [{ media: { url: imageUrl }, ...(imageAlt ? { description: imageAlt } : {}) }] });
	}

	if (buttons.length > 0) {
		components.push({
			type: 1,
			components: buttons.slice(0, 5).map(({ label, url: href }) => ({ type: 2, style: LINK_BUTTON_STYLE, label, url: href }))
		});
	}

	return { component: { type: 17, accent_color: ACCENT_COLOR, components } };
}

// Escape <, >, &, and line separators to match the byte length read by crawlers in HTML.
export function serializeDiscordEmbed(payload: ReturnType<typeof buildDiscordEmbed>) {
	const json = JSON.stringify(payload).replace(/[<>&\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
	if (Buffer.byteLength(json, "utf8") > DISCORD_EMBED_MAX_BYTES) {
		throw new Error(`Discord 컴포넌트 임베드가 ${DISCORD_EMBED_MAX_BYTES}바이트를 넘었어요`);
	}
	return json;
}

export function getDiscordEmbedInput(name: string, base: string): DiscordEmbedInput | null {
	const image = (key: keyof typeof OG_IMAGES) => ({ imageUrl: `${base}${OG_IMAGES[key].url}`, imageAlt: OG_IMAGES[key].alt });
	const invite = { label: "초대하기", url: `${base}/invite` };
	const dashboard = { label: "대시보드", url: `${base}/servers` };

	switch (name) {
		case "home":
			return { title: "시루봇", description: "한국어 커뮤니티 올인원 봇", url: base, ...image("home"), buttons: [invite, dashboard] };
		case "invite":
			return { title: "시루봇 초대", description: "초대하면 바로 쓸 수 있어요.", url: `${base}/invite`, ...image("invite"), buttons: [invite, dashboard] };
		case "track":
			return {
				title: "시루봇 차트",
				description: "요즘 서버에서 많이 트는 노래예요.",
				url: `${base}/track`,
				...image("track"),
				buttons: [{ label: "차트 보기", url: `${base}/track` }, invite]
			};
		default:
			return null;
	}
}
