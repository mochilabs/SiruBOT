// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { VERIFY_PAGE_DEFAULTS } from "@sirubot/utils/security";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VerifyClient } from "./verify-client";

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));

const account = { name: "당면", handle: "dangmyeon", avatar: null };
const fetchMock = vi.fn();
const turnstile = { render: vi.fn<(box: HTMLElement, options: { callback: (value: string) => void }) => string>(() => "widget"), remove: vi.fn() };
let host: HTMLDivElement;
let root: Root;

const press = (label: string) => act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === label)!.click());
const pass = (answer: string) => act(async () => turnstile.render.mock.lastCall![1].callback(answer));

beforeEach(async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("fetch", fetchMock);
	window.turnstile = turnstile as never;
	fetchMock.mockReset().mockResolvedValue(new Response("{}"));
	turnstile.render.mockClear();
	host = document.body.appendChild(document.createElement("div"));
	root = createRoot(host);
	await act(async () => root.render(<VerifyClient token="t" siteKey="k" page={VERIFY_PAGE_DEFAULTS} guildId="123" guildName="서버" account={account} />));
});

afterEach(async () => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("VerifyClient", () => {
	it("opens the check only after the button, then finishes by itself", async () => {
		expect(host.textContent).toContain("@dangmyeon");
		expect(turnstile.render).not.toHaveBeenCalled();
		await press("인증하기");
		expect(turnstile.render).toHaveBeenCalledOnce();
		expect(fetchMock).not.toHaveBeenCalled();
		await pass("answer");
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ response: "answer" });
		expect(host.textContent).toContain("인증했어요!");
		expect(host.querySelector("a")?.getAttribute("href")).toBe("https://discord.com/channels/123");
	});

	it("closes itself ten seconds after it is done, and says so when the browser refuses", async () => {
		const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
		await press("인증하기");
		vi.useFakeTimers();
		await pass("answer");
		expect(host.textContent).toContain("10초 뒤에 이 창이 닫혀요.");
		await act(async () => vi.advanceTimersByTimeAsync(9_000));
		expect(host.textContent).toContain("1초 뒤에");
		expect(close).not.toHaveBeenCalled();
		await act(async () => vi.advanceTimersByTimeAsync(2_000));
		expect(close).toHaveBeenCalledOnce();
		expect(host.textContent).toContain("이제 이 창을 닫아도 돼요.");
	});

	it("stays open when asked to", async () => {
		const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
		await press("인증하기");
		vi.useFakeTimers();
		await pass("answer");
		await press("닫지 않기");
		await act(async () => vi.advanceTimersByTimeAsync(20_000));
		expect(close).not.toHaveBeenCalled();
	});

	it("sends one answer even when the check passes again", async () => {
		fetchMock.mockReturnValue(new Promise(() => undefined));
		await press("인증하기");
		await pass("first");
		await pass("second");
		expect(fetchMock).toHaveBeenCalledOnce();
	});

	it("shows why it failed and starts a new check only when asked", async () => {
		fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "역할을 주지 못했어요." }), { status: 502 }));
		await press("인증하기");
		await pass("first");
		expect(host.textContent).toContain("역할을 주지 못했어요.");
		expect(turnstile.render).toHaveBeenCalledOnce();
		await press("다시 하기");
		await pass("second");
		expect(host.textContent).toContain("인증했어요!");
	});

	it("warns someone who opened a link for another account, without checking anything", async () => {
		await press("내가 아닌가요?");
		expect(host.textContent).toContain("다른 계정의 링크예요");
		expect(turnstile.render).not.toHaveBeenCalled();
		await press("내 계정이 맞아요");
		expect(host.textContent).toContain("인증하기");
	});
});
