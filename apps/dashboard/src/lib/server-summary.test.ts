import { BIRTHDAY_SETTINGS_DEFAULTS } from "@sirubot/utils/birthdayCelebration";
import { DEFAULT_GREETINGS } from "@sirubot/utils/memberGreeting";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
	guildFindUnique,
	ticketConfigFindUnique,
	ticketCount,
	starboardFindUnique,
	securityFindUnique,
	rolePanelCount,
	customCommandCount,
	guildAssetCount,
	giveawayCount,
	getBirthdaySettings,
	listScheduledMessages,
	forwardDataApiGet,
} = vi.hoisted(() => ({
	guildFindUnique: vi.fn(),
	ticketConfigFindUnique: vi.fn(),
	ticketCount: vi.fn(),
	starboardFindUnique: vi.fn(),
	securityFindUnique: vi.fn(),
	rolePanelCount: vi.fn(),
	customCommandCount: vi.fn(),
	guildAssetCount: vi.fn(),
	giveawayCount: vi.fn(),
	getBirthdaySettings: vi.fn(),
	listScheduledMessages: vi.fn(),
	forwardDataApiGet: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
	db: {
		guild: { findUnique: guildFindUnique },
		ticketConfig: { findUnique: ticketConfigFindUnique },
		ticket: { count: ticketCount },
		starboardSettings: { findUnique: starboardFindUnique },
		securitySettings: { findUnique: securityFindUnique },
		rolePanel: { count: rolePanelCount },
		customCommand: { count: customCommandCount },
		guildAsset: { count: guildAssetCount },
		giveaway: { count: giveawayCount },
	},
}));

vi.mock("@/lib/birthday-celebration", () => ({ getBirthdaySettings }));
vi.mock("@/lib/scheduled-messages", () => ({ listScheduledMessages }));
vi.mock("@/lib/data-api/client", () => ({ forwardDataApiGet }));

import { buildServerSummary, serverSummarySchema } from "./server-summary";

const GUILD_ID = "123456789012345678";
const CH_TEXT = "223456789012345671";
const CH_VOICE = "223456789012345672";
const CH_WELCOME = "223456789012345673";
const CH_TICKET = "223456789012345674";
const CH_STAR = "223456789012345675";
const CH_JTC = "223456789012345676";
const CH_COUNT = "223456789012345677";
const CH_BDAY = "223456789012345678";
const MSG_ID = "323456789012345679";
const ROLE_DJ = "423456789012345670";

function seedEmptyRows() {
	guildFindUnique.mockResolvedValue(null);
	ticketConfigFindUnique.mockResolvedValue(null);
	ticketCount.mockResolvedValue(0);
	starboardFindUnique.mockResolvedValue(null);
	securityFindUnique.mockResolvedValue(null);
	getBirthdaySettings.mockResolvedValue(BIRTHDAY_SETTINGS_DEFAULTS);
	rolePanelCount.mockResolvedValue(0);
	customCommandCount.mockResolvedValue(0);
	guildAssetCount.mockResolvedValue(0);
	listScheduledMessages.mockResolvedValue([]);
	giveawayCount.mockResolvedValue(0);
	forwardDataApiGet.mockResolvedValue({ ok: true, data: { subscriptions: [] } });
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	seedEmptyRows();
});

describe("buildServerSummary", () => {
	it("행이 없어도 기본값으로 모든 기능을 채우고 스키마 검증을 통과해요", async () => {
		const summary = await buildServerSummary(GUILD_ID);

		expect(serverSummarySchema.safeParse(summary).success).toBe(true);
		expect(summary).toEqual({
			disabledModules: [],
			features: {
				channels: { panelChannelId: null, voiceChannelId: null, hasDjRole: false },
				social: { total: 0, needsAttention: 0 },
				profile: { themePreset: "pink" },
				assets: { count: 0 },
				music: { volume: 10, repeat: "off", related: false },
				welcome: { enabled: false, channelId: null, useImage: true },
				goodbye: { enabled: false, channelId: null, useImage: true },
				birthday: { enabled: false, channelId: null, sendTime: "09:00" },
				rolePanels: { count: 0 },
				ticket: { enabled: false, panelChannelId: null, posted: false, openCount: 0 },
				starboard: { channelId: null, emoji: "⭐", threshold: 3 },
				security: { spam: false, invites: false, trap: false, verify: false },
				jtc: { enabled: false, markerChannelId: null },
				counting: { enabled: false, channelId: null },
				customCommands: { count: 0 },
				scheduledMessages: { active: 0 },
				giveaways: { running: 0 },
				ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
				emojiEnlarge: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
				quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
				commandChannels: {
					music: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
					other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
				},
				embedFix: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 0 },
				flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			},
		});
		expect(forwardDataApiGet).toHaveBeenCalledWith(
			`/v1/guilds/${GUILD_ID}/social/subscriptions`,
			{ timeoutMs: 3_000 },
		);
	});

	it("저장된 설정과 카운트를 정규화해 요약으로 모아요", async () => {
		guildFindUnique.mockResolvedValue({
			disabledModules: ["fun", "unknown-module"],
			panelChannelId: CH_TEXT,
			voiceChannelId: CH_VOICE,
			musicCommandsEnabled: false,
			musicCommandsEnabledChannelIds: [CH_TEXT],
			musicCommandsDisabledChannelIds: [],
			commandsEnabled: true,
			commandsEnabledChannelIds: [],
			commandsDisabledChannelIds: [],
			djRoleId: ROLE_DJ,
			themePreset: "purple",
			volume: 45,
			repeat: "queue",
			related: true,
			welcome: { ...DEFAULT_GREETINGS.welcome, enabled: true, channelId: CH_WELCOME, useImage: true },
			goodbye: { ...DEFAULT_GREETINGS.goodbye, enabled: true, channelId: CH_TEXT, useImage: false, image: null },
			jtcEnabled: true,
			jtcMarkerChannelId: CH_JTC,
			countingEnabled: true,
			countingChannelId: CH_COUNT,
			aiEnabled: false,
			aiEnabledChannelIds: [CH_TEXT, CH_WELCOME],
			aiDisabledChannelIds: [],
			emojiEnlargeEnabled: true,
			emojiEnlargeEnabledChannelIds: [],
			emojiEnlargeDisabledChannelIds: [CH_WELCOME],
			quoteEnabled: false,
			quoteEnabledChannelIds: [CH_TEXT],
			quoteDisabledChannelIds: [],
			embedFixEnabled: true,
			embedFixEnabledChannelIds: [],
			embedFixDisabledChannelIds: [],
			embedFixSites: ["x", "instagram", "x", "invalid-site"],
			flightEnabled: true,
			flightEnabledChannelIds: [],
			flightDisabledChannelIds: [CH_TEXT],
		});
		ticketConfigFindUnique.mockResolvedValue({ enabled: true, panelChannelId: CH_TICKET, panelMessageId: MSG_ID });
		ticketCount.mockResolvedValue(3);
		starboardFindUnique.mockResolvedValue({ channelId: CH_STAR, emoji: "🌟", threshold: 5 });
		getBirthdaySettings.mockResolvedValue({
			...BIRTHDAY_SETTINGS_DEFAULTS,
			card: { ...BIRTHDAY_SETTINGS_DEFAULTS.card, enabled: true, channelId: CH_BDAY },
			sendTime: "08:30",
		});
		rolePanelCount.mockResolvedValue(2);
		customCommandCount.mockResolvedValue(4);
		guildAssetCount.mockResolvedValue(5);
		listScheduledMessages.mockResolvedValue([{ seriesId: "s1" }, { seriesId: "s2" }]);
		giveawayCount.mockResolvedValue(1);
		forwardDataApiGet.mockResolvedValue({
			ok: true,
			data: {
				subscriptions: [
					{ status: "active" },
					{ status: "failed" },
					{ status: "disabled" },
				],
			},
		});

		const summary = await buildServerSummary(GUILD_ID);

		expect(serverSummarySchema.safeParse(summary).success).toBe(true);
		expect(summary.disabledModules).toEqual(["fun"]);
		expect(summary.features.channels).toEqual({
			panelChannelId: CH_TEXT,
			voiceChannelId: CH_VOICE,
			hasDjRole: true,
		});
		expect(summary.features.commandChannels).toEqual({
			music: { enabled: false, enabledChannelCount: 1, disabledChannelCount: 0 },
			other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
		});
		expect(summary.features.social).toEqual({ total: 3, needsAttention: 2 });
		expect(summary.features.profile).toEqual({ themePreset: "purple" });
		expect(summary.features.assets).toEqual({ count: 5 });
		expect(summary.features.music).toEqual({ volume: 45, repeat: "queue", related: true });
		expect(summary.features.welcome).toEqual({ enabled: true, channelId: CH_WELCOME, useImage: true });
		expect(summary.features.goodbye).toEqual({ enabled: true, channelId: CH_TEXT, useImage: false });
		expect(summary.features.birthday).toEqual({ enabled: true, channelId: CH_BDAY, sendTime: "08:30" });
		expect(summary.features.rolePanels).toEqual({ count: 2 });
		expect(summary.features.ticket).toEqual({ enabled: true, panelChannelId: CH_TICKET, posted: true, openCount: 3 });
		expect(summary.features.starboard).toEqual({ channelId: CH_STAR, emoji: "🌟", threshold: 5 });
		expect(summary.features.jtc).toEqual({ enabled: true, markerChannelId: CH_JTC });
		expect(summary.features.counting).toEqual({ enabled: true, channelId: CH_COUNT });
		expect(summary.features.customCommands).toEqual({ count: 4 });
		expect(summary.features.scheduledMessages).toEqual({ active: 2 });
		expect(summary.features.giveaways).toEqual({ running: 1 });
		expect(summary.features.ai).toEqual({ enabled: false, enabledChannelCount: 2, disabledChannelCount: 0 });
		expect(summary.features.emojiEnlarge).toEqual({ enabled: true, enabledChannelCount: 0, disabledChannelCount: 1 });
		expect(summary.features.quote).toEqual({ enabled: false, enabledChannelCount: 1, disabledChannelCount: 0 });
		expect(summary.features.embedFix).toEqual({ enabled: true, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 2 });
		expect(summary.features.flight).toEqual({ enabled: true, enabledChannelCount: 0, disabledChannelCount: 1 });
	});

	it("한 출처가 실패하면 그 기능만 null이 되고 나머지는 정상으로 내려줘요", async () => {
		starboardFindUnique.mockRejectedValueOnce(new Error("db timeout"));
		forwardDataApiGet.mockResolvedValueOnce({ ok: false, status: 502, message: null });

		const summary = await buildServerSummary(GUILD_ID);

		expect(serverSummarySchema.safeParse(summary).success).toBe(true);
		expect(summary.features.starboard).toBeNull();
		expect(summary.features.social).toBeNull();
		expect(summary.features.music).toEqual({ volume: 10, repeat: "off", related: false });
		expect(summary.features.ticket).toEqual({ enabled: false, panelChannelId: null, posted: false, openCount: 0 });
		expect(summary.features.birthday).toEqual({ enabled: false, channelId: null, sendTime: "09:00" });
		expect(console.warn).toHaveBeenCalledTimes(2);
	});

	it("티켓 설정과 열린 티켓 수 중 하나만 실패해도 ticket만 null이 돼요", async () => {
		ticketCount.mockRejectedValueOnce(new Error("count failed"));

		const summary = await buildServerSummary(GUILD_ID);

		expect(summary.features.ticket).toBeNull();
		expect(summary.features.rolePanels).toEqual({ count: 0 });
	});

	it("모든 출처가 실패해도 예외를 던지지 않고 전부 null로 채워요", async () => {
		const boom = new Error("offline");
		guildFindUnique.mockRejectedValue(boom);
		ticketConfigFindUnique.mockRejectedValue(boom);
		ticketCount.mockRejectedValue(boom);
		starboardFindUnique.mockRejectedValue(boom);
		securityFindUnique.mockRejectedValue(boom);
		getBirthdaySettings.mockRejectedValue(boom);
		rolePanelCount.mockRejectedValue(boom);
		customCommandCount.mockRejectedValue(boom);
		guildAssetCount.mockRejectedValue(boom);
		listScheduledMessages.mockRejectedValue(boom);
		giveawayCount.mockRejectedValue(boom);
		forwardDataApiGet.mockResolvedValue({ ok: false, status: 503, message: null });

		const summary = await buildServerSummary(GUILD_ID);

		expect(serverSummarySchema.safeParse(summary).success).toBe(true);
		expect(summary.disabledModules).toEqual([]);
		for (const value of Object.values(summary.features)) {
			expect(value).toBeNull();
		}
	});
});
