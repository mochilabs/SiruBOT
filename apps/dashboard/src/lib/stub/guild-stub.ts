"use client";

import { BIRTHDAY_SETTINGS_DEFAULTS } from "@sirubot/utils/birthdayCelebration";
import { SECURITY_DEFAULTS } from "@sirubot/utils/security";
import { STARBOARD_SETTINGS_DEFAULTS } from "@sirubot/utils/starboard";
import { TICKET_CONFIG_DEFAULTS } from "@sirubot/utils/ticket";

import { GUILD_SETTINGS_DEFAULTS } from "@/lib/schemas";
import type { ServerSummary } from "@/lib/server-summary-schema";

export const STUB_GUILD_ID = "100000000000000001";

const CH_GENERAL = "200000000000000200";
const CH_NOTICE = "200000000000000201";
const CH_CHAT = "200000000000000202";
const CH_MUSIC = "200000000000000203";
const CH_CMD = "200000000000000204";
const CH_VOICE = "200000000000000210";
const CH_LOUNGE = "200000000000000211";
const CH_KARAOKE = "200000000000000212";
const CH_JTC = "200000000000000213";
const CH_STAGE = "200000000000000214";
const CH_RULES = "200000000000000220";
const CH_LOG = "200000000000000230";
const LOG_CHANNELS = ["메모", "메모장", "일기", "사진", "링크", "공부", "독서"].map((name, i) => ({ id: `20000000000000024${i}`, name }));
const CH_GONE = "200000000000000299";

const ch = (id: string, name: string, type: number, parentId: string | null, position: number) => ({ id, name, type, parentId, position });

const CHANNELS = [
	ch(CH_GENERAL, "일반", 4, null, 0),
	ch(CH_NOTICE, "공지", 5, CH_GENERAL, 0),
	ch(CH_CHAT, "잡담", 0, CH_GENERAL, 1),
	ch(CH_MUSIC, "음악-신청", 0, CH_GENERAL, 2),
	ch(CH_CMD, "봇-명령어", 0, CH_GENERAL, 3),
	ch(CH_VOICE, "음성", 4, null, 1),
	ch(CH_LOUNGE, "라운지", 2, CH_VOICE, 0),
	ch(CH_KARAOKE, "노래방", 2, CH_VOICE, 1),
	ch(CH_JTC, "방 만들기", 2, CH_VOICE, 2),
	ch(CH_STAGE, "스테이지", 13, CH_VOICE, 3),
	ch(CH_RULES, "규칙", 0, null, 0),
	ch(CH_LOG, "기록", 4, null, 2),
	...LOG_CHANNELS.map((channel, i) => ch(channel.id, channel.name, 0, CH_LOG, i))
];
const LOG_IDS = LOG_CHANNELS.map((channel) => channel.id);

// Channel scopes that show each state of the feature page: AI on with a few channels off,
// emoji enlarge fully off, quote off but on in most channels (suggests flipping), embed fix on
// with channels off plus one channel the server no longer has.
const STUB_CHANNEL_TOGGLES = {
	emojiEnlargeEnabled: false,
	emojiEnlargeEnabledChannelIds: [],
	emojiEnlargeDisabledChannelIds: [],
	quoteEnabled: false,
	quoteEnabledChannelIds: [CH_CHAT, CH_MUSIC, CH_CMD, ...LOG_IDS],
	quoteDisabledChannelIds: [],
	embedFixEnabled: true,
	embedFixEnabledChannelIds: [],
	embedFixDisabledChannelIds: [CH_NOTICE, CH_RULES, CH_GONE],
	embedFixSites: ["x", "instagram", "pixiv"],
	musicCommandsEnabled: false,
	musicCommandsEnabledChannelIds: [CH_CMD],
	musicCommandsDisabledChannelIds: [],
	commandsEnabled: true,
	commandsEnabledChannelIds: [],
	commandsDisabledChannelIds: [CH_NOTICE, CH_RULES],
};

const ROLES = [
	{ id: "300", name: "운영진", color: "#ff7a90", position: 5, managed: false },
	{ id: "301", name: "DJ", color: "#6ea8ff", position: 4, managed: false },
	{ id: "302", name: "멤버", color: null, position: 1, managed: false },
	{ id: "303", name: "게이머", color: "#5fb3a1", position: 3, managed: false },
	{ id: "304", name: "음악 감상", color: "#f0b232", position: 3, managed: false },
	{ id: "305", name: "공지 알림", color: "#ee6f8b", position: 2, managed: false },
	{ id: "306", name: "스터디", color: "#8a7bff", position: 2, managed: false }
];

const stubIso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
const STUB_IMAGE = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#8a7bff"/><circle cx="160" cy="90" r="40" fill="#fff" opacity=".6"/></svg>');

const stubUuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const stubPanelButton = (n: number, roleId: string, label: string, emoji: string | null, style: "secondary" | "primary" | "success" | "danger", position: number) => ({ id: stubUuid(n), roleId, label, emoji, style, position });

const STUB_ROLE_PANELS = [
	{
		id: "panel1", guildId: STUB_GUILD_ID, name: "관심사 역할", title: "관심사 역할을 골라요", description: "버튼을 누르면 역할을 받고, 한 번 더 누르면 해제돼요.", imageUrl: STUB_IMAGE, imageLayout: "gallery", imagePosition: "middle", accentColor: "#5fb3a1", mode: "button", clickCount: 342, channelId: CH_CHAT, messageId: "900000000000000001", createdAt: stubIso(20), updatedAt: stubIso(2),
		buttons: [
			stubPanelButton(1, "303", "게이머", "🎮", "primary", 0),
			stubPanelButton(2, "304", "음악 감상", "🎧", "success", 1),
			stubPanelButton(3, "306", "스터디", "📚", "secondary", 2),
			stubPanelButton(4, "305", "공지 알림", "🔔", "danger", 3)
		]
	},
	{
		id: "panel2", guildId: STUB_GUILD_ID, name: "이벤트 알림", title: "이벤트 알림 받기", description: "이모지로 반응하면 이벤트 알림 역할을 받아요.", imageUrl: STUB_IMAGE, imageLayout: "thumbnail", imagePosition: "middle", accentColor: null, mode: "reaction", clickCount: 58, channelId: null, messageId: null, createdAt: stubIso(6), updatedAt: stubIso(6),
		buttons: [
			stubPanelButton(5, "305", "공지 알림", "🔔", "secondary", 0),
			stubPanelButton(6, "303", "게이머", "🎮", "secondary", 1)
		]
	},
	{
		id: "panel3", guildId: STUB_GUILD_ID, name: "새 패널", title: "역할 패널", description: "역할을 선택해 주세요.", imageUrl: null, imageLayout: "gallery", imagePosition: "middle", accentColor: null, mode: "button", clickCount: 0, channelId: null, messageId: null, createdAt: stubIso(0), updatedAt: stubIso(0),
		buttons: []
	}
];

const stubArt = (color: string) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="${color}"/><circle cx="80" cy="80" r="32" fill="#fff" opacity=".55"/></svg>`);

const STUB_TRACKS = [
	["밤편지", "아이유", "#8a7bff", 253_000],
	["Love wins all", "아이유", "#ee6f8b", 271_000],
	["Spring Day", "BTS", "#5fb3a1", 274_000],
	["Hype Boy", "NewJeans", "#f0b232", 179_000],
	["Ditto", "NewJeans", "#6ea8ff", 185_000],
	["Super Shy", "NewJeans", "#cd7f32", 155_000]
].map(([title, artist, color, duration], i) => ({
	id: `t${i}`,
	title: title as string,
	artist: artist as string,
	duration: duration as number,
	thumbnail: stubArt(color as string),
	url: `https://www.youtube.com/watch?v=stub${i}`,
	source: "youtube",
	totalPlays: 30 - i * 4
}));

const STUB_LIVE_PLAYER = {
	guildId: STUB_GUILD_ID,
	playing: true,
	paused: false,
	positionMs: 72_000,
	durationMs: STUB_TRACKS[0]!.duration,
	trackTitle: STUB_TRACKS[0]!.title,
	trackAuthor: STUB_TRACKS[0]!.artist,
	artworkUrl: STUB_TRACKS[0]!.thumbnail,
	trackUri: STUB_TRACKS[0]!.url,
	isStream: false,
	queue: STUB_TRACKS.slice(1).map((track) => ({ title: track.title, author: track.artist, durationMs: track.duration, artworkUrl: track.thumbnail, uri: track.url, isStream: false, requesterName: "데모 관리자" })),
	queueLength: STUB_TRACKS.length - 1,
	repeatMode: "off" as const,
	volume: 60,
	requesterName: "데모 관리자",
	requesterAvatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
	sourceName: "youtube",
	filters: { toggles: ["nightcore"], eq: [8, 6.5, 3, 0, -2.5, -1.5, 2, 5, 7, 4.5], eqPreset: null, spatial: { enabled: true, sound: "natural" as const, level: "normal" as const } },
	updatedAt: Date.now(),
	ageMs: 0,
	stale: false
};

const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

function stubGet(path: string): unknown | undefined {
	switch (path) {
		case "/settings":
			return { ...GUILD_SETTINGS_DEFAULTS, ...STUB_CHANNEL_TOGGLES, panelChannelId: CH_MUSIC, voiceChannelId: CH_LOUNGE, djRoleId: "301", jtcEnabled: true, jtcCategoryId: CH_VOICE, jtcMarkerChannelId: CH_JTC };
		case "/summary":
			return {
				disabledModules: [],
				features: {
					channels: { panelChannelId: CH_MUSIC, voiceChannelId: CH_LOUNGE, hasDjRole: true },
					social: { total: 3, needsAttention: 2 },
					profile: { themePreset: GUILD_SETTINGS_DEFAULTS.themePreset },
					assets: { count: 3 },
					music: { volume: GUILD_SETTINGS_DEFAULTS.volume, repeat: GUILD_SETTINGS_DEFAULTS.repeat, related: GUILD_SETTINGS_DEFAULTS.related },
					welcome: { enabled: false, channelId: null, useImage: true },
					goodbye: { enabled: false, channelId: null, useImage: true },
					birthday: { enabled: true, channelId: CH_CHAT, sendTime: BIRTHDAY_SETTINGS_DEFAULTS.sendTime },
					rolePanels: { count: STUB_ROLE_PANELS.length },
					ticket: { enabled: TICKET_CONFIG_DEFAULTS.enabled, panelChannelId: null, posted: false, openCount: 0 },
					starboard: { channelId: CH_CHAT, emoji: STARBOARD_SETTINGS_DEFAULTS.emoji, threshold: 3 },
					security: { spam: true, invites: false, trap: true, verify: true },
					jtc: { enabled: true, markerChannelId: CH_JTC },
					counting: { enabled: false, channelId: null },
					customCommands: { count: 2 },
					scheduledMessages: { active: 0 },
					giveaways: { running: 0 },
					ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 2 },
					emojiEnlarge: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
					quote: { enabled: false, enabledChannelCount: 10, disabledChannelCount: 0 },
					commandChannels: { music: { enabled: false, enabledChannelCount: 1, disabledChannelCount: 0 }, other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 2 } },
					embedFix: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 3, siteCount: 3 },
					flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
				},
			} satisfies ServerSummary;
		case "/channels":
			return { channels: CHANNELS };
		case "/roles":
			return { roles: ROLES };
		case "/ai":
			return { enabled: true, enabledChannelIds: [], disabledChannelIds: [CH_NOTICE, CH_RULES], historyCount: 4 };
		case "/custom-commands":
			return {
					ok: true,
					prefix: "!",
					slashCount: 1,
					commands: [
						{ id: "cc1", name: "아침브리핑", description: "오늘 일정과 인사를 보내요", method: "prefix", spec: { steps: [{}, {}, {}] }, createdAt: stubIso(9), updatedAt: stubIso(2) },
						{ id: "cc2", name: "공지", description: "", method: "slash", spec: { steps: [{}] }, createdAt: stubIso(5), updatedAt: stubIso(5) }
					]
				};
		case "/assets":
			return {
					assets: [
						{ id: "as1", name: "welcome-banner.png", url: STUB_IMAGE, mimeType: "image/png", sizeBytes: 482_000, createdAt: stubIso(12) },
						{ id: "as2", name: "logo.webp", url: STUB_IMAGE, mimeType: "image/webp", sizeBytes: 96_000, createdAt: stubIso(4) },
						{ id: "as3", name: "event-poster.gif", url: STUB_IMAGE, mimeType: "image/gif", sizeBytes: 2_300_000, createdAt: stubIso(1) }
					]
				};
		case "/bot-profile":
			return {
				profile: {
					guildId: STUB_GUILD_ID,
					nickname: "시루",
					username: "시루봇",
					guildAvatarUrl: null,
					guildBannerUrl: null,
					globalAvatarUrl: null,
					canChangeNickname: true,
					lastApply: null,
					updatedAt: Date.now()
				},
				hub: { guilds: 1, subscribed: true },
				refreshFailed: false
			};
		case "/role-panels":
			return STUB_ROLE_PANELS;
		case "/live":
			return { player: STUB_LIVE_PLAYER, hub: { guilds: 1, subscribed: true, staleMs: 0 } };
		case "/player":
			return { totalPlays: 128, recent: STUB_TRACKS.map((track, i) => ({ ...track, playedAt: stubIso(i / 4), requestedById: "1" })), top: STUB_TRACKS.map((track, i) => ({ ...track, playCount: 24 - i * 3 })) };
		case "/player/charts/melon":
			return { id: "melon", fetchedAt: Date.now(), entries: Array.from({ length: 100 }, (_, i) => ({ rank: i + 1, title: STUB_TRACKS[i % STUB_TRACKS.length]!.title, artist: STUB_TRACKS[i % STUB_TRACKS.length]!.artist, artworkUrl: STUB_TRACKS[i % STUB_TRACKS.length]!.thumbnail })) };
		case "/player/voice-context":
			return { voice: { inVoice: true, voiceChannelName: "라운지", botVoiceChannelName: "라운지", canControl: true, canPlay: true } };
		case "/player/search":
			return { tracks: STUB_TRACKS.map((track) => ({ title: track.title, author: track.artist, durationMs: track.duration, artworkUrl: track.thumbnail, uri: track.url, sourceName: "youtube", isStream: false })) };
		case "/greeting":
			return { welcome: null, goodbye: null };
		case "/social/subscriptions":
			return {
					subscriptions: [
						{ id: "sub1", guildId: STUB_GUILD_ID, platform: "youtube", sourcePlatformId: "UC1", sourceName: "시루 공식 채널", targetChannelId: CH_MUSIC, messageTemplate: null, webhookName: null, webhookAvatarUrl: null, showThumbnail: true, status: "active", createdAt: stubIso(8), updatedAt: stubIso(8) },
						{ id: "sub2", guildId: STUB_GUILD_ID, platform: "chzzk", sourcePlatformId: "c2", sourceName: "시루 라이브", targetChannelId: CH_MUSIC, messageTemplate: "{channel} 방송 시작!", webhookName: "방송알림", webhookAvatarUrl: null, showThumbnail: false, status: "disabled", createdAt: stubIso(6), updatedAt: stubIso(3) },
						{ id: "sub3", guildId: STUB_GUILD_ID, platform: "twitch", sourcePlatformId: "t3", sourceName: "sirulive", targetChannelId: CH_MUSIC, messageTemplate: null, webhookName: null, webhookAvatarUrl: null, showThumbnail: true, status: "failed", createdAt: stubIso(3), updatedAt: stubIso(1) }
					]
				};
		case "/security":
			return { ...SECURITY_DEFAULTS, alertChannelId: CH_CHAT, spamLevel: "normal", trapChannelId: CH_MUSIC, gateChannelId: CH_CHAT, gateRoleId: "304" };
		case "/security/status":
			return { missingPermissions: ["멤버 추방"], permissionUrl: "https://discord.com/oauth2/authorize", turnstile: true, guildImages: { banner: null, splash: null } };
		case "/starboard":
			return { ...STARBOARD_SETTINGS_DEFAULTS, channelId: CH_CHAT, threshold: 3 };
		case "/birthday":
			return { ...BIRTHDAY_SETTINGS_DEFAULTS, card: { ...BIRTHDAY_SETTINGS_DEFAULTS.card, enabled: true, channelId: CH_CHAT }, roleId: "304" };
		case "/ticket":
			return { guildId: STUB_GUILD_ID, ...TICKET_CONFIG_DEFAULTS };
		case "/ticket/tickets":
			return { tickets: [] };
		case "/stats":
			return {
				ok: true,
				range: { days: 30, since: null },
				totalPlays: 128,
				topTracks: [],
				topRequesters: [],
				dailyCounts: [6, 4, 9, 12, 7, 15, 20].map((count, i) => ({ date: day(6 - i), count })),
				period: { first: day(6), last: day(0) }
			};
		default:
			return undefined;
	}
}

/** Writes to these paths are kept, so the preview behaves like a saved server. */
const PERSISTED_PATHS = new Set(["/settings", "/ai"]);

export interface GuildStubRequest {
	method: string;
	path: string;
	body: unknown;
}

declare global {
	interface Window {
		/** Every write the stub received, for checking request bodies in the preview. */
		__guildStubRequests?: GuildStubRequest[];
	}
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export function installGuildStub(): () => void {
	const original = window.fetch;
	const saved = new Map<string, unknown>();
	window.__guildStubRequests = [];
	window.fetch = async (input, init) => {
		const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
		const url = new URL(raw, window.location.origin);
		const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();

		if (url.pathname === "/api/auth/session") {
			return json({ user: { id: "1", name: "데모 관리자", image: null }, expires: new Date(Date.now() + 86_400_000).toISOString() });
		}
		if (url.pathname === "/api/servers") {
			return json({ guilds: [] });
		}
		const prefix = `/api/servers/${STUB_GUILD_ID}`;
		if (url.pathname.startsWith(prefix)) {
			const path = url.pathname.slice(prefix.length);
			const stored = saved.get(path) ?? stubGet(path);
			const settings = saved.get("/settings") as { disabledModules?: string[] } | undefined;
			const data = path === "/summary" && settings?.disabledModules ? { ...(stored as ServerSummary), disabledModules: settings.disabledModules } : stored;
			if (method === "GET") return data === undefined ? json({ error: "스텁에 없는 요청이에요." }, 404) : json(data);
			let patch: unknown = {};
			try {
				patch = typeof init?.body === "string" ? JSON.parse(init.body) : {};
			} catch {
			}
			window.__guildStubRequests?.push({ method, path, body: patch });
			const next = { ...(typeof data === "object" && data ? data : {}), ...(typeof patch === "object" && patch ? patch : {}) };
			if (PERSISTED_PATHS.has(path) && method !== "DELETE") saved.set(path, next);
			return json(next);
		}
		return original(input, init);
	};
	return () => {
		window.fetch = original;
		delete window.__guildStubRequests;
	};
}
