import { type ChannelToggle, resolveChannelToggle, setChannelToggleValue } from "@sirubot/utils/guildSettingsContract";
import { describe, expect, it } from "vitest";

import {
	channelSwitchValue,
	countChannelToggle,
	countSelection,
	countsSentence,
	defaultFlipImpact,
	defaultStateText,
	groupByCategory,
	isException,
	matchesChannelQuery,
	setChannelsValue,
	toggleChannels,
} from "./channel-toggle-view";

const ch = (id: string, name: string, type: number, parentId: string | null, position: number) => ({ id, name, type, parentId, position });

// Discord order: no-category channels first, then 일반 (position 0), then 기록 (position 1).
const RAW = [
	ch("c2", "기록", 4, null, 1),
	ch("c1", "일반", 4, null, 0),
	ch("m2", "메모", 0, "c2", 0),
	ch("g2", "잡담", 0, "c1", 1),
	ch("g1", "공지", 5, "c1", 0),
	ch("v1", "라운지", 2, "c1", 2),
	ch("n1", "규칙", 0, null, 0),
	ch("m1", "메모", 0, "c1", 3),
];
const { channels, categories } = toggleChannels(RAW);

const toggle = (enabled: boolean, on: string[] = [], off: string[] = []): ChannelToggle => ({ enabled, enabledChannelIds: on, disabledChannelIds: off });

describe("toggleChannels", () => {
	it("keeps text and announcement channels in Discord order with their category", () => {
		expect(channels.map((channel) => channel.id)).toEqual(["n1", "g1", "g2", "m1", "m2"]);
		expect(channels.find((channel) => channel.id === "m2")?.categoryId).toBe("c2");
		expect(categories.get("c2")).toBe("기록");
	});
});

describe("countChannelToggle", () => {
	it("counts on, off and following channels from the channel values and the default", () => {
		expect(countChannelToggle(toggle(true, [], ["g2", "gone"]), channels)).toEqual({ total: 5, on: 4, off: 1, following: 4 });
		expect(countChannelToggle(toggle(false, ["g2"]), channels)).toEqual({ total: 5, on: 1, off: 4, following: 4 });
	});

	it("words the counts", () => {
		expect(countsSentence({ total: 73, on: 70, off: 3, following: 70 })).toBe("활성 채널 70 / 73");
		expect(countsSentence({ total: 5, on: 5, off: 0, following: 5 })).toBe("활성 채널 5 / 5");
		expect(countsSentence({ total: 5, on: 0, off: 5, following: 5 })).toBe("활성 채널 0 / 5");
		expect(countsSentence({ total: 0, on: 0, off: 0, following: 0 })).toBe("텍스트 채널이 아직 없어요.");
	});
});

describe("groupByCategory", () => {
	it("groups channels by category in Discord order, channels outside a category first", () => {
		expect(groupByCategory(channels, categories).map((group) => [group.name, group.channels.map((channel) => channel.id)])).toEqual([
			["카테고리 없음", ["n1"]],
			["일반", ["g1", "g2", "m1"]],
			["기록", ["m2"]],
		]);
	});

	it("matches a search by channel name, category name or id", () => {
		const memo = channels.find((channel) => channel.id === "m2")!;
		expect(matchesChannelQuery(memo, "기록", "메")).toBe(true);
		expect(matchesChannelQuery(memo, "기록", "기록")).toBe(true);
		expect(matchesChannelQuery(memo, "기록", "m2")).toBe(true);
		expect(matchesChannelQuery(memo, "기록", "잡담")).toBe(false);
	});
});

describe("defaultFlipImpact", () => {
	it("counts channels that switch with the default and values that become equal to it", () => {
		expect(defaultFlipImpact(toggle(true, ["n1"], ["g2", "m1"]), false, channels)).toEqual({ switching: 2, cleared: 2, clearedGone: 0, kept: 1 });
		expect(defaultFlipImpact(toggle(true, [], ["g2"]), false, null)).toEqual({ switching: null, cleared: 1, clearedGone: 0, kept: 0 });
	});

	it("counts values of deleted channels apart from existing ones", () => {
		expect(defaultFlipImpact(toggle(true, [], ["g2", "gone"]), false, channels)).toEqual({ switching: 4, cleared: 1, clearedGone: 1, kept: 0 });
		expect(defaultFlipImpact(toggle(false, ["gone"]), false, channels).kept).toBe(0);
	});
});

describe("channel switch", () => {
	it("marks channels whose own value differs from the default", () => {
		expect(isException(toggle(true, [], ["g2"]), "g2")).toBe(true);
		expect(isException(toggle(true, [], ["g2"]), "g1")).toBe(false);
	});

	it("clears the channel value when the switch lands on the default", () => {
		const current = toggle(true, [], ["g2"]);
		expect(setChannelToggleValue(current, "g2", channelSwitchValue(current, true))).toEqual(toggle(true, [], []));
		expect(setChannelToggleValue(current, "g1", channelSwitchValue(current, false))).toEqual(toggle(true, [], ["g2", "g1"]));
		for (const channel of channels) expect(resolveChannelToggle(current, channel.id)).toBe(channel.id !== "g2");
	});
});

describe("defaultStateText", () => {
	it("shows the default and how many channels differ next to the switch", () => {
		expect(defaultStateText(toggle(true))).toBe("기본값 · 켜짐");
		expect(defaultStateText(toggle(false, ["a", "b", "c"]))).toBe("기본값 · 꺼짐 · 3개 채널에서 켜짐");
		expect(defaultStateText(toggle(true, [], ["g2", "gone"]), channels)).toBe("기본값 · 켜짐 · 1개 채널에서 꺼짐");
	});
});

describe("setChannelsValue", () => {
	it("switches every chosen channel and keeps only values that differ from the default", () => {
		const current = toggle(true, [], ["a"]);
		expect(setChannelsValue(current, ["a", "b", "c"], false)).toEqual(toggle(true, [], ["a", "b", "c"]));
		expect(setChannelsValue(current, ["a", "b"], true)).toEqual(toggle(true, [], []));
		expect(setChannelsValue(toggle(false, ["a", "b"]), ["b", "c"], null)).toEqual(toggle(false, ["a"], []));
	});

	it("counts on, off and differing channels in the selection", () => {
		expect(countSelection(toggle(false, ["a"], ["b"]), ["a", "b", "c"])).toEqual({ on: 1, off: 2, exceptions: 1 });
	});
});
