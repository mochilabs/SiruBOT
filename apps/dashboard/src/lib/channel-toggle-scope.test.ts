import { describe, expect, it } from "vitest";

import { channelScopeView, toggleForChannels, toggleForScope, toggleForSwitch } from "./channel-toggle-scope";

const toggle = (enabled: boolean, on: string[] = [], off: string[] = []) => ({ enabled, enabledChannelIds: on, disabledChannelIds: off });

describe("channelScopeView", () => {
	it("기본값이 켜져 있으면 모든 채널, 켠 채널만 있으면 특정 채널로 보여요", () => {
		expect(channelScopeView(toggle(true, [], ["a"]), null)).toEqual({ active: true, scope: "all", channelIds: [], excludedCount: 1, pendingChannels: false });
		expect(channelScopeView(toggle(false, ["a"]), null)).toEqual({ active: true, scope: "channels", channelIds: ["a"], excludedCount: 0, pendingChannels: false });
	});

	it("모든 채널에서 동작 중에 특정 채널을 고르면 채널을 고를 때까지 그대로예요", () => {
		expect(channelScopeView(toggle(true), "channels")).toEqual({ active: true, scope: "channels", channelIds: [], excludedCount: 0, pendingChannels: true });
	});

	it("어디서도 동작하지 않으면 꺼짐이고 마지막으로 고른 범위와 기억한 채널을 보여요", () => {
		expect(channelScopeView(toggle(false), null)).toMatchObject({ active: false, scope: "all", channelIds: [] });
		expect(channelScopeView(toggle(false), "channels", ["a"])).toMatchObject({ active: false, scope: "channels", channelIds: ["a"] });
	});
});

describe("toggleForSwitch", () => {
	it("끄면 모든 채널 값을 지워요", () => {
		expect(toggleForSwitch(toggle(true, [], ["a"]), false, "all", [])).toEqual(toggle(false));
	});

	it("켜면 범위를 따르고, 고른 채널이 없으면 모든 채널로 켜요", () => {
		expect(toggleForSwitch(toggle(false), true, "channels", ["a"])).toEqual(toggle(false, ["a"]));
		expect(toggleForSwitch(toggle(false), true, "channels", [])).toEqual(toggle(true));
		expect(toggleForSwitch(toggle(false, [], ["b"]), true, "all", [])).toEqual(toggle(true, [], ["b"]));
	});
});

describe("toggleForScope / toggleForChannels", () => {
	it("모든 채널로 바꿔도 디스코드에서 끈 채널은 꺼진 채로 둬요", () => {
		expect(toggleForScope(toggle(true, [], ["b"]), "all", [])).toEqual(toggle(true, [], ["b"]));
		expect(toggleForScope(toggle(true, [], ["b"]), "channels", ["a"])).toEqual(toggle(false, ["a"]));
		expect(toggleForScope(toggle(true, [], ["b"]), "channels", [])).toEqual(toggle(true, [], ["b"]));
	});

	it("채널을 고르면 그 채널만 켜져요", () => {
		expect(toggleForChannels(["a", "c"])).toEqual(toggle(false, ["a", "c"]));
	});
});
