import { ONBOARDING_INTENT_IDS } from "@sirubot/utils/onboarding";
import { describe, expect, it } from "vitest";

import type { ServerSummary } from "@/lib/server-summary-schema";

import { countOnboardingProgress, getOnboardingProgress } from "./onboarding-progress";
import { SERVER_TABS } from "./server-tabs";

const EMPTY: ServerSummary = {
	disabledModules: [],
	features: {
		channels: { panelChannelId: null, voiceChannelId: null, hasDjRole: false },
		social: { total: 0, needsAttention: 0 },
		profile: null,
		assets: null,
		music: null,
		welcome: { enabled: false, channelId: null, useImage: true },
		goodbye: null,
		birthday: null,
		rolePanels: { count: 0 },
		ticket: { enabled: false, panelChannelId: null, posted: false, openCount: 0 },
		starboard: null,
		security: { spam: false, invites: false, trap: false, verify: false },
		jtc: { enabled: false, markerChannelId: null },
		counting: null,
		customCommands: null,
		scheduledMessages: null,
		giveaways: null,
		ai: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
		emojiEnlarge: null,
		quote: null,
		commandChannels: null,
		embedFix: null,
		flight: null,
	},
};

const with_ = (features: Partial<ServerSummary["features"]>): ServerSummary => ({ ...EMPTY, features: { ...EMPTY.features, ...features } });

describe("getOnboardingProgress", () => {
	it("returns nothing without intents", () => {
		expect(getOnboardingProgress([], EMPTY)).toEqual([]);
	});

	it("points every item at a real server tab", () => {
		const tabs = new Set<string>(SERVER_TABS.map((tab) => tab.key));
		for (const entry of getOnboardingProgress(ONBOARDING_INTENT_IDS, EMPTY)) {
			for (const item of entry.items) expect(tabs.has(item.tab)).toBe(true);
		}
	});

	it("marks music done by panel channel, voice channel is optional", () => {
		const [music] = getOnboardingProgress(["music"], with_({ channels: { panelChannelId: "1".repeat(18), voiceChannelId: null, hasDjRole: false } }));
		expect(music.items.map((item) => [item.key, item.done])).toEqual([
			["music-panel", true],
			["music-voice", false],
		]);
		expect(countOnboardingProgress([music])).toEqual({ done: 1, total: 1 });
	});

	it("needs both enabled and a channel for welcome", () => {
		const channelId = "1".repeat(18);
		const find = (summary: ServerSummary) => getOnboardingProgress(["community"], summary)[0].items.find((item) => item.key === "welcome");
		expect(find(with_({ welcome: { enabled: true, channelId: null, useImage: true } }))?.done).toBe(false);
		expect(find(with_({ welcome: { enabled: true, channelId, useImage: true } }))?.done).toBe(true);
	});

	it("counts community items from role panels, ticket and temp voice", () => {
		const summary = with_({
			rolePanels: { count: 2 },
			ticket: { enabled: true, panelChannelId: null, posted: true, openCount: 0 },
			jtc: { enabled: true, markerChannelId: null },
		});
		expect(countOnboardingProgress(getOnboardingProgress(["community"], summary))).toEqual({ done: 3, total: 4 });
	});

	it("treats ai as done with the server default or channel opt-ins", () => {
		const done = (ai: ServerSummary["features"]["ai"]) => getOnboardingProgress(["ai"], with_({ ai }))[0].items[0].done;
		expect(done({ enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 })).toBe(false);
		expect(done({ enabled: false, enabledChannelCount: 2, disabledChannelCount: 0 })).toBe(true);
		expect(done({ enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 })).toBe(true);
		expect(done(null)).toBe(false);
	});

	it("treats alerts as done once a subscription exists", () => {
		expect(getOnboardingProgress(["alerts"], with_({ social: { total: 1, needsAttention: 0 } }))[0].items[0].done).toBe(true);
		expect(getOnboardingProgress(["alerts"], with_({ social: null }))[0].items[0].done).toBe(false);
	});
});
