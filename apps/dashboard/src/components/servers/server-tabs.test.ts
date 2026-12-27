import { commandModule, gatedModuleForNamespace, getBotModule, messageFeatureModule } from "@sirubot/utils/modules";
import { describe, expect, it } from "vitest";

import { FEATURES } from "./feature-registry";
import {
	DEFAULT_SERVER_TAB,
	getTabModule,
	LEGACY_TAB_ALIASES,
	resolveServerTab,
	SERVER_TAB_GROUP_ORDER,
	SERVER_TAB_GROUPS,
	SERVER_TABS,
	type ServerTabKey,
} from "./server-tabs";

describe("server-tabs", () => {
	it("기본 탭과 첫 번째 탭은 기능 목록(home)이에요", () => {
		expect(DEFAULT_SERVER_TAB).toBe("home");
		expect(SERVER_TABS[0]?.key).toBe("home");
		expect(resolveServerTab(null)).toBe("home");
		expect(resolveServerTab(undefined)).toBe("home");
		expect(resolveServerTab("")).toBe("home");
		expect(resolveServerTab("does-not-exist")).toBe("home");
		expect(resolveServerTab("toString")).toBe("home");
		expect(resolveServerTab("player-live")).toBe("home");
	});

	it("현재 탭 키는 모두 자기 자신으로 해석돼요", () => {
		for (const tab of SERVER_TABS) {
			expect(resolveServerTab(tab.key)).toBe(tab.key);
		}
	});

	it("옛 ?tab= 키와 별칭이 모두 새 키로 해석돼요", () => {
		const expectedLegacy: Record<string, ServerTabKey> = {
			overview: "home",
			modules: "home",
			mixer: "music",
			greeting: "welcome",
			"chat-tools": "emoji-enlarge",
			music: "music",
			stats: "stats",
			ai: "ai",
			"custom-commands": "custom-commands",
			channels: "channels",
			ticket: "ticket",
			starboard: "starboard",
			birthday: "birthday",
			"scheduled-messages": "scheduled-messages",
			giveaways: "giveaways",
			"role-panels": "role-panels",
			social: "social",
			jtc: "jtc",
			profile: "profile",
			assets: "assets",
		};

		for (const [legacyKey, target] of Object.entries(expectedLegacy)) {
			expect(resolveServerTab(legacyKey)).toBe(target);
		}
		for (const [alias, target] of Object.entries(LEGACY_TAB_ALIASES)) {
			expect(resolveServerTab(alias)).toBe(target);
		}
	});

	it("모든 기능 키의 모듈 매핑이 packages/utils/src/modules.ts와 일치해요", () => {
		const expectedModules: Record<ServerTabKey, ReturnType<typeof getTabModule>> = {
			home: null,
			channels: messageFeatureModule("music-channel"),
			"channel-features": null,
			"command-channels": null,
			security: messageFeatureModule("security"),
			social: null,
			profile: null,
			assets: null,
			music: commandModule("music"),
			stats: commandModule("music"),
			welcome: messageFeatureModule("greeting"),
			goodbye: messageFeatureModule("greeting"),
			"role-panels": gatedModuleForNamespace("role-panel"),
			ticket: gatedModuleForNamespace("ticket"),
			starboard: messageFeatureModule("starboard"),
			jtc: messageFeatureModule("temp-voice"),
			birthday: messageFeatureModule("birthday"),
			counting: messageFeatureModule("counting"),
			"custom-commands": messageFeatureModule("custom-command"),
			"scheduled-messages": "community",
			giveaways: commandModule("giveaway"),
			ai: messageFeatureModule("ai-mention"),
			"emoji-enlarge": messageFeatureModule("emoji-enlarge"),
			quote: messageFeatureModule("message-quote"),
			"embed-fix": messageFeatureModule("embed-fix"),
			flight: messageFeatureModule("flight"),
		};

		for (const tab of SERVER_TABS) {
			expect(getTabModule(tab.key)).toBe(expectedModules[tab.key]);
			// A module with one feature sits in the general group instead of a group of its own.
			if (expectedModules[tab.key] !== null && tab.key !== "security") {
				expect(tab.group).toBe(expectedModules[tab.key]);
			}
		}
	});

	it("같은 묶음의 기능은 이어져 있어요. 흩어지면 메뉴에 묶음이 두 번 나와요", () => {
		const runs = FEATURES.map((feature) => feature.group).filter((group, index, all) => group !== all[index - 1]);
		expect(runs).toEqual([...new Set(runs)]);
	});

	it("묶음 순서와 라벨이 모듈 정의와 일치하고 관리는 숨겨져요", () => {
		expect(SERVER_TAB_GROUP_ORDER).toEqual(["general", "music", "community", "ai", "utility", "fun"]);
		expect(SERVER_TAB_GROUPS.general).toBe("기본");
		expect(SERVER_TAB_GROUPS.music).toBe(getBotModule("music").label);
		expect(SERVER_TAB_GROUPS.community).toBe(getBotModule("community").label);
		expect(SERVER_TAB_GROUPS.ai).toBe(getBotModule("ai").label);
		expect(SERVER_TAB_GROUPS.utility).toBe(getBotModule("utility").label);
		expect(SERVER_TAB_GROUPS.fun).toBe(getBotModule("fun").label);
		expect("admin" in SERVER_TAB_GROUPS).toBe(false);
	});
});
