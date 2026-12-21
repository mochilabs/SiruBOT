// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
	botPresent: false,
	polls: [] as boolean[],
	dismiss: vi.fn(),
	push: vi.fn(),
}));

vi.mock("@/hooks/use-server-onboarding", () => ({
	useServerOnboarding: (_guildId: string, options: { poll?: boolean }) => {
		state.polls.push(Boolean(options.poll));
		return {
			data: { intents: [], dismissed: false, botPresent: state.botPresent },
			error: null,
			isLoading: false,
			reload: vi.fn(),
			saveIntents: vi.fn(),
			dismiss: state.dismiss,
		};
	},
}));
vi.mock("@/hooks/use-server-summary", () => ({
	useServerSummary: () => ({ data: null, error: null, isLoading: true, patch: vi.fn(), reload: vi.fn() }),
}));
vi.mock("@/components/navbar/navbar-slots", () => ({ NavbarContextPortal: () => null }));
vi.mock("@/components/motion/primitives", () => ({
	SlideSwap: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("next/link", () => ({
	default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/notify", () => ({ notifyApiError: vi.fn(), notifySaved: vi.fn() }));

import { BOT_WAIT_LIMIT_MS, OnboardingFlow, previousStage } from "./onboarding-flow";

let container: HTMLDivElement;
let root: Root;

const render = (initialFor: string | null = null) =>
	act(() => root.render(<OnboardingFlow guildId="123456789012345678" initialFor={initialFor} switcher={null} />));

beforeEach(() => {
	vi.useFakeTimers();
	state.botPresent = false;
	state.polls = [];
	state.dismiss.mockReset().mockResolvedValue(undefined);
	state.push.mockReset();
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
	vi.useRealTimers();
});

describe("OnboardingFlow", () => {
	it("stops polling after the limit and offers a retry", () => {
		render();
		expect(state.polls.at(-1)).toBe(true);
		act(() => vi.advanceTimersByTime(BOT_WAIT_LIMIT_MS));
		expect(state.polls.at(-1)).toBe(false);
		const retry = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("다시 확인"));
		expect(retry).toBeTruthy();
		expect(container.querySelector('a[href="/servers"]')).toBeTruthy();

		act(() => retry?.click());
		expect(state.polls.at(-1)).toBe(true);
	});

	it("moves on to the purpose cards once the bot is present, preselecting from ?for=", () => {
		state.botPresent = true;
		render("ai,bogus");
		const pressed = [...container.querySelectorAll('button[aria-pressed="true"]')].map((button) => button.textContent);
		expect(pressed).toHaveLength(1);
		expect(pressed[0]).toContain("AI 채팅");
	});

	it("skips the whole onboarding without picking a purpose", async () => {
		state.botPresent = true;
		render();
		const skip = [...document.body.querySelectorAll('[aria-label="단계 이동"] button')].find((button) => button.textContent === "건너뛰기");
		expect(skip).toBeTruthy();

		await act(async () => skip?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
		expect(state.dismiss).toHaveBeenCalledOnce();
		expect(state.push).toHaveBeenCalledWith("/servers/123456789012345678");
	});

	it("still lets them in when closing the prompt fails", async () => {
		state.botPresent = true;
		state.dismiss.mockRejectedValue(new Error("offline"));
		render();
		const skip = [...document.body.querySelectorAll('[aria-label="단계 이동"] button')].find((button) => button.textContent === "건너뛰기");

		await act(async () => skip?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
		expect(state.push).toHaveBeenCalledWith("/servers/123456789012345678");
	});
});

describe("previousStage", () => {
	it("walks back through the setup steps to the intent picker", () => {
		expect(previousStage({ kind: "done" }, 2)).toEqual({ kind: "setup", index: 1 });
		expect(previousStage({ kind: "setup", index: 1 }, 2)).toEqual({ kind: "setup", index: 0 });
		expect(previousStage({ kind: "setup", index: 0 }, 2)).toEqual({ kind: "intents" });
	});

	it("has nothing before the intent picker or the bot wait", () => {
		expect(previousStage({ kind: "intents" }, 2)).toBeNull();
		expect(previousStage({ kind: "wait" }, 2)).toBeNull();
	});
});
