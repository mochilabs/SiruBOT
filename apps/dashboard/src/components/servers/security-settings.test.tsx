// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SECURITY_DEFAULTS, SECURITY_MESSAGES, type SecuritySettings as Settings } from "@sirubot/utils/security";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SecuritySettings } from "./security-settings";

const remote = vi.hoisted(() => ({ data: null as unknown, status: undefined as unknown, mutate: vi.fn() }));
vi.mock("@/lib/swr", () => ({
	createApiFetcher: () => vi.fn(),
	useGuildResource: (_id: string, path: string) => ({
		data: path === "/security" ? remote.data : remote.status,
		error: undefined,
		isLoading: false,
		mutate: remote.mutate,
		guildUrl: `/api/servers/g${path}`,
		redirectToLogin: vi.fn(),
	}),
}));
const channels = [
	{ id: "101", name: "자유채팅", type: 0 },
	{ id: "102", name: "함정", type: 0 },
];
vi.mock("@/hooks/use-guild-settings", () => ({ useGuildChannels: () => ({ channels, error: null, reload: vi.fn() }), useGuildRoles: () => ({ roles: [{ id: "301", name: "멤버", color: 0, position: 1 }], error: null, reload: vi.fn() }) }));
vi.mock("@/lib/notify", () => ({ notifyUndoable: vi.fn(), notifySaved: vi.fn(), notifyApiError: vi.fn() }));

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

const button = (text: string, scope: ParentNode = document) => [...scope.querySelectorAll("button")].find((el) => el.textContent?.trim() === text)!;
const show = async (settings: Partial<Settings>) => {
	remote.data = { ...SECURITY_DEFAULTS, ...settings };
	await act(async () => root.render(<SecuritySettings guildId="g" guildName="길드" />));
};

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	fetchMock = vi.fn(async () => new Response(JSON.stringify(remote.data), { status: 200 }));
	vi.stubGlobal("fetch", fetchMock);
	remote.status = undefined;
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("security settings", () => {
	it("warns when nobody would see the alerts, and names the permissions the bot lacks", async () => {
		remote.status = { missingPermissions: ["멤버 추방"], permissionUrl: "https://discord.com/oauth2/authorize?x=1" };
		await show({ spamLevel: "normal" });
		expect(host.textContent).toContain("누가 걸렸는지 볼 수 없어요");
		expect(host.textContent).toContain("멤버 추방");
		expect(host.querySelector('a[href^="https://discord.com/oauth2"]')).not.toBeNull();
	});

	it("previews the message with sample words filled in", async () => {
		await show({ gateMethod: "image", messages: { gate: { text: "{서버}의 함정", accentColor: null } } });
		expect(host.querySelector("textarea")!.value).toBe("{서버}의 함정");
		expect(host.textContent).toContain("새벽 게임 길드의 함정");

		await act(async () => button("기본으로 되돌리기").click());
		expect(host.querySelector("textarea")!.value).toBe(SECURITY_MESSAGES.gate.text);
	});

	it("creates the trap at once, and asks before turning it off", async () => {
		await show({});
		await act(async () => button("함정 채널 만들기").click());
		expect(fetchMock.mock.calls[0]![0]).toBe("/api/servers/g/security/trap");
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ op: "create" });

		fetchMock.mockClear();
		await show({ trapChannelId: "102" });
		await act(async () => button("허니팟 끄기", host).click());
		expect(fetchMock).not.toHaveBeenCalled();
		await act(async () => button("허니팟 끄기", document.querySelector('[role="dialog"]')!).click());
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ op: "off" });
	});

	it("offers a new trap when the old channel is gone", async () => {
		await show({ trapChannelId: "999" });
		expect(host.textContent).toContain("쓰던 함정 채널이 없어졌어요");
		expect(button("함정 채널 만들기", host)).toBeDefined();
	});

	it("shows the page editor only for Turnstile, with the server's own words", async () => {
		await show({ gatePage: { ...SECURITY_DEFAULTS.gatePage, title: "{서버} 입장" } });
		expect(host.textContent).toContain("인증 페이지 꾸미기");
		expect(host.textContent).toContain("길드 입장");
		expect(host.textContent).toContain("비밀번호, QR 코드, 결제 정보는 묻지 않아요");
		await show({ gateMethod: "image" });
	});

	it("turns verification off only after asking", async () => {
		await show({ gateChannelId: "101", gateRoleId: "301" });
		await act(async () => button("인증 끄기", host).click());
		expect(fetchMock).not.toHaveBeenCalled();
		await act(async () => button("인증 끄기", document.querySelector('[role="dialog"]')!).click());
		expect(fetchMock.mock.calls[0]![0]).toBe("/api/servers/g/security/gate");
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ op: "gateOff" });
	});
});
