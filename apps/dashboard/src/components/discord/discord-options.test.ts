import { describe, expect, it } from "vitest";

import { ChannelTypeValue, type DiscordChannelSummary } from "@/types/discord";

import { buildChannelOptions, buildRoleOptions, CHANNEL_TYPE_GROUP } from "./discord-options";

function channel(
  id: string,
  type: number,
  parentId: string | null,
  position: number,
): DiscordChannelSummary {
  return { id, name: id, type, parentId, position };
}

const CHANNELS: DiscordChannelSummary[] = [
  channel("b", ChannelTypeValue.GuildCategory, null, 1),
  channel("b-text", ChannelTypeValue.GuildText, "b", 0),
  channel("a", ChannelTypeValue.GuildCategory, null, 0),
  channel("a-text", ChannelTypeValue.GuildText, "a", 0),
  channel("general", ChannelTypeValue.GuildText, null, 0),
];

describe("buildChannelOptions", () => {
	it("Discord 순서로 나열하고 카테고리별로 묶는다", () => {
		const options = buildChannelOptions(CHANNELS, {
			types: [ChannelTypeValue.GuildText],
		});
		expect(options.map((option) => option.value)).toEqual([
			"general",
			"a-text",
			"b-text",
		]);
		expect(options.map((option) => option.group)).toEqual([
			"카테고리 없음",
			"a",
			"b",
		]);
	});

	it("목록에 없는 선택값은 삭제된 채널로 남긴다", () => {
		const options = buildChannelOptions(CHANNELS, {
			types: [ChannelTypeValue.GuildText],
			selectedIds: ["gone-1"],
		});
		expect(options.at(-1)).toMatchObject({
			value: "gone-1",
			group: "삭제된 채널",
		});
	});

	it("목록을 못 불러왔으면 삭제됐다고 단정하지 않는다", () => {
		const options = buildChannelOptions(null, { selectedIds: ["saved-1"] });
		expect(options.at(-1)).toEqual({ value: "saved-1", label: "saved-1 (이름을 불러오지 못했어요)" });
	});

	it("이미 목록에 있는 선택값은 중복으로 넣지 않는다", () => {
		const options = buildChannelOptions(CHANNELS, {
			types: [ChannelTypeValue.GuildText],
			selectedIds: ["general"],
		});
		expect(options.filter((option) => option.value === "general")).toHaveLength(1);
	});

	it("noneLabel을 주면 맨 앞에 선택 안 함 항목을 넣는다", () => {
		const options = buildChannelOptions(CHANNELS, { noneLabel: "사용 안 함" });
		expect(options[0]).toMatchObject({ value: "", label: "사용 안 함" });
	});

	it("groupByCategory를 끄면 그룹 없이 나열한다", () => {
		const options = buildChannelOptions(CHANNELS, {
			types: [ChannelTypeValue.GuildCategory],
			groupByCategory: false,
		});
		expect(options.map((option) => option.value)).toEqual(["a", "b"]);
		expect(options.every((option) => option.group === undefined)).toBe(true);
	});
});

describe("CHANNEL_TYPE_GROUP", () => {
	it("채팅·음성·카테고리·전체 묶음을 고를 수 있다", () => {
		const pick = (types: readonly number[]) =>
			buildChannelOptions(CHANNELS, { types, groupByCategory: false }).map((option) => option.value);

		expect(pick(CHANNEL_TYPE_GROUP.chat)).toEqual(["general", "a-text", "b-text"]);
		expect(pick(CHANNEL_TYPE_GROUP.voice)).toEqual([]);
		expect(pick(CHANNEL_TYPE_GROUP.category)).toEqual(["a", "b"]);
		expect(pick(CHANNEL_TYPE_GROUP.all)).toEqual([
			"general",
			"a",
			"a-text",
			"b",
			"b-text",
		]);
	});

	it("묶음을 섞어 쓸 수 있다", () => {
		const mixed = [...CHANNEL_TYPE_GROUP.chat, ...CHANNEL_TYPE_GROUP.category];
		expect(
			buildChannelOptions(CHANNELS, { types: mixed, groupByCategory: false }).map((o) => o.value),
		).toEqual(["general", "a", "a-text", "b", "b-text"]);
	});
});

describe("buildRoleOptions", () => {
	const roles = [
		{ id: "low", name: "아래", color: null, position: 1, managed: false },
		{ id: "top", name: "위", color: "#ff0000", position: 10, managed: false },
	];

	it("역할은 위에서 아래(position 큰 순)로 나열한다", () => {
		expect(buildRoleOptions(roles).map((option) => option.value)).toEqual([
			"top",
			"low",
		]);
	});

	it("목록에 없는 선택값은 삭제된 역할로 남긴다", () => {
		const options = buildRoleOptions(roles, { selectedIds: ["gone"] });
		expect(options.at(-1)).toMatchObject({
			value: "gone",
			label: "gone (삭제된 역할)",
		});
	});

	it("역할 목록을 못 불러왔으면 삭제됐다고 단정하지 않는다", () => {
		const options = buildRoleOptions(null, { selectedIds: ["saved"] });
		expect(options.at(-1)).toEqual({ value: "saved", label: "saved (이름을 불러오지 못했어요)" });
	});
});
