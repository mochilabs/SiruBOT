// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerSummary } from "@/lib/server-summary-schema";

import { OnboardingChecklist } from "./onboarding-checklist";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
	data: null as { intents: string[]; dismissed: boolean; botPresent: boolean } | null,
	dismiss: vi.fn(),
}));

vi.mock("@/hooks/use-server-onboarding", () => ({
	useServerOnboarding: () => ({ data: state.data, error: null, isLoading: false, reload: vi.fn(), saveIntents: vi.fn(), dismiss: state.dismiss }),
}));
vi.mock("@/lib/notify", () => ({ notifyApiError: vi.fn(), notifySaved: vi.fn() }));
vi.mock("next/link", () => ({
	default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
		<a href={href} {...rest}>
			{children}
		</a>
	),
}));

const summary = {
	disabledModules: [],
	features: {
		channels: { panelChannelId: null, voiceChannelId: null, hasDjRole: false },
		social: null,
		profile: null,
		assets: null,
		music: null,
		welcome: null,
		goodbye: null,
		birthday: null,
		rolePanels: null,
		ticket: null,
		starboard: null,
		security: { spam: false, invites: false, trap: false, verify: false },
		jtc: null,
		counting: null,
		customCommands: null,
		scheduledMessages: null,
		giveaways: null,
		ai: null,
		emojiEnlarge: null,
		quote: null,
		commandChannels: null,
		embedFix: null,
		flight: null,
	},
} as ServerSummary;

let container: HTMLDivElement;
let root: Root;
const onSelect = vi.fn();

const render = () => act(() => root.render(<OnboardingChecklist guildId="123456789012345678" summary={summary} onSelect={onSelect} />));

beforeEach(() => {
	vi.clearAllMocks();
	state.data = { intents: ["music"], dismissed: false, botPresent: true };
	state.dismiss.mockResolvedValue(undefined);
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

describe("OnboardingChecklist", () => {
	it("renders nothing once dismissed", () => {
		state.data = { intents: ["music"], dismissed: true, botPresent: true };
		render();
		expect(container.textContent).toBe("");
	});

	it("asks for a purpose with a link to the onboarding page when none is saved", () => {
		state.data = { intents: [], dismissed: false, botPresent: true };
		render();
		expect(container.querySelector("a")?.getAttribute("href")).toBe("/servers/123456789012345678/onboarding");
	});

	it("shows the count and opens the item's tab", () => {
		render();
		expect(container.textContent).toContain("1개 중 0개 완료");
		const item = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("음악 패널 채널"));
		act(() => item?.click());
		expect(onSelect).toHaveBeenCalledWith("channels");
	});

	it("dismisses on 닫기", async () => {
		render();
		const close = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("닫기"));
		await act(async () => close?.click());
		expect(state.dismiss).toHaveBeenCalledOnce();
	});
});
