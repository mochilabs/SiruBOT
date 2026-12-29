// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DEFAULT_GREETINGS } from "@sirubot/utils/memberGreeting";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerSummary } from "@/lib/server-summary-schema";

const mocks = vi.hoisted(() => ({
	fetch: vi.fn(),
	mutate: vi.fn(),
	push: vi.fn(),
	notifyApiError: vi.fn(),
	notifySaved: vi.fn(),
	pick: { current: null as ((value: string) => void) | null, disabled: false },
}));
vi.mock("swr", () => ({ useSWRConfig: () => ({ mutate: mocks.mutate }) }));
vi.mock("@/lib/swr", () => ({ fetchWithSessionRetry: mocks.fetch }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }), usePathname: () => "/" }));
vi.mock("@/lib/notify", () => ({ notifyApiError: mocks.notifyApiError, notifySaved: mocks.notifySaved, notifyUndoable: vi.fn() }));
vi.mock("@/hooks/use-guild-settings", () => ({ useGuildChannels: () => ({ channels: [] }), useGuildSettings: vi.fn() }));
vi.mock("@/hooks/use-server-summary", () => ({ useServerSummary: vi.fn() }));
vi.mock("@/hooks/use-server-onboarding", () => ({ useServerOnboarding: vi.fn() }));
vi.mock("@/components/discord/channel-select", () => ({
	ChannelSelect: ({ onChange, disabled }: { onChange: (value: string) => void; disabled: boolean }) => {
		mocks.pick.current = onChange;
		mocks.pick.disabled = disabled;
		return null;
	},
}));

import { IntentSetupStep } from "./intent-setup-step";

const GUILD = "123456789012345678";
const CHANNEL = "100000000000000003";
const summary = { disabledModules: [], features: { welcome: { enabled: false, channelId: null, useImage: true } } } as unknown as ServerSummary;

let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.clearAllMocks();
	mocks.fetch.mockReset();
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
	await act(async () => root.render(<IntentSetupStep intent="community" guildId={GUILD} summary={summary} patchSummary={vi.fn()} reloadSummary={vi.fn()} />));
});

afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
});

describe("온보딩 환영 메시지 채널", () => {
	it("인사 설정이 없는 새 서버도 기본 인사에 채널을 넣어 저장해요", async () => {
		mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ welcome: null, goodbye: null }) }).mockResolvedValueOnce({ ok: true, json: async () => ({}) });

		await act(async () => mocks.pick.current!(CHANNEL));

		expect(mocks.fetch).toHaveBeenLastCalledWith(
			`/api/servers/${GUILD}/greeting`,
			expect.objectContaining({ method: "PATCH", body: JSON.stringify({ welcome: { ...DEFAULT_GREETINGS.welcome, channelId: CHANNEL } }) }),
		);
		expect(mocks.notifySaved).toHaveBeenCalled();
		expect(mocks.mutate).toHaveBeenCalledWith(`/api/servers/${GUILD}/greeting`);
	});

	it("저장하는 동안 채널을 다시 고를 수 없어요", async () => {
		let finish!: (value: unknown) => void;
		mocks.fetch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
		await act(async () => mocks.pick.current!(CHANNEL));
		expect(mocks.pick.disabled).toBe(true);

		await act(async () => finish({ ok: false, status: 500, json: async () => ({}) }));
		expect(mocks.pick.disabled).toBe(false);
		expect(mocks.notifyApiError).toHaveBeenCalled();
	});

	it("로그인이 풀렸으면 로그인 화면으로 보내요", async () => {
		mocks.fetch.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) });
		await act(async () => mocks.pick.current!(CHANNEL));
		expect(mocks.push).toHaveBeenCalledWith(expect.stringContaining("/login?callbackUrl="));
	});
});
