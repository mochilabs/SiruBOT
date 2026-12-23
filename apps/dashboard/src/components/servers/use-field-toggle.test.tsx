// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { type ChannelToggle, restoreChannelToggleDefault, setChannelToggleDefault } from "@sirubot/utils/guildSettingsContract";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { InstantToggleBinding } from "./instant-switch";
import { useFieldToggle } from "./use-field-toggle";

const notify = vi.hoisted(() => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));
vi.mock("@/lib/notify", () => notify);

afterEach(() => vi.unstubAllGlobals());

describe("useFieldToggle", () => {
	it("undo keeps what changed after the toggle", async () => {
		vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
		const save = vi.fn<(fields: ChannelToggle) => Promise<void>>().mockResolvedValue(undefined);
		let binding: InstantToggleBinding;
		function Probe({ toggle }: { toggle: ChannelToggle }) {
			binding = useFieldToggle<ChannelToggle>({
				key: "ai:default",
				label: "AI 채팅 기본값",
				onCopy: "켰어요.",
				offCopy: "껐어요.",
				checked: toggle.enabled,
				current: toggle,
				baseline: toggle,
				fields: (next) => setChannelToggleDefault(toggle, next),
				undo: restoreChannelToggleDefault,
				commit: vi.fn(),
				restore: vi.fn(),
				save,
			});
			return null;
		}
		const root = createRoot(document.createElement("div"));
		await act(async () => root.render(<Probe toggle={{ enabled: true, enabledChannelIds: [], disabledChannelIds: ["101"] }} />));
		await act(async () => binding.onToggle(false));
		await act(async () => root.render(<Probe toggle={{ enabled: false, enabledChannelIds: ["102"], disabledChannelIds: [] }} />));

		await act(async () => (notify.notifyUndoable.mock.calls[0]![2] as () => void)());

		expect(save).toHaveBeenLastCalledWith({ enabled: true, enabledChannelIds: ["102"], disabledChannelIds: ["101"] });
		await act(async () => root.unmount());
	});
});
