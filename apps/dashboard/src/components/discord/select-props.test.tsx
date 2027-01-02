// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ChannelSelect } from "@/components/discord/channel-select";
import { RoleSelect } from "@/components/discord/role-select";

const { select } = vi.hoisted(() => ({ select: vi.fn() }));

vi.mock("@/components/servers/searchable-select", () => ({
	SearchableSelect: (props: Record<string, unknown>) => {
		select(props);
		return null;
	},
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function propsOf(element: React.ReactElement) {
	const root = createRoot(document.createElement("div"));
	act(() => root.render(element));
	const props = select.mock.lastCall?.[0];
	act(() => root.unmount());
	return props;
}

beforeEach(() => select.mockClear());

describe.each([
	["ChannelSelect", (props: object) => <ChannelSelect channels={[]} {...props} />, <ChannelSelect key="c" channels={null} />, "채널 선택"],
	["RoleSelect", (props: object) => <RoleSelect roles={[]} {...props} />, <RoleSelect key="r" roles={null} />, "역할 선택"],
])("%s", (_name, render, loading, placeholder) => {
	it("keeps an empty value controlled", () => {
		expect(propsOf(render({}))).toMatchObject({ value: "", searchable: true, disabled: false, placeholder });
		expect(propsOf(render({ multiple: true }))).toMatchObject({ value: [], multiple: true });
	});

	it("keeps missing ids as options unless keepMissing is off", () => {
		const values = (props: object) => propsOf(render(props)).options.map((option: { value: string }) => option.value);
		expect(values({ value: "1" })).toEqual(["1"]);
		expect(values({ multiple: true, value: ["1", "2"] })).toEqual(["1", "2"]);
		expect(values({ value: "1", keepMissing: false })).toEqual([]);
	});

	it("is disabled until the list has loaded", () => {
		expect(propsOf(loading).disabled).toBe(true);
	});

	it("passes field attributes through", () => {
		const onChange = vi.fn();
		const passed = { id: "field", className: "w-full", "aria-label": "이름", "aria-describedby": "hint", onChange };
		expect(propsOf(render(passed))).toMatchObject(passed);
	});
});
