// @vitest-environment happy-dom
import { act, type ReactNode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import type { ServerSummary } from "@/lib/server-summary-schema";

import { fetchServerSummary, useServerSummary } from "./use-server-summary";

const remote = vi.hoisted(() => ({
	data: undefined as ServerSummary | undefined,
	error: undefined as unknown,
	isLoading: false,
	mutate: vi.fn(),
	calls: [] as Array<{ guildId: string; path: string; options: { fetcher: unknown; enabled?: boolean } }>,
}));

vi.mock("@/lib/swr", async (importActual) => {
	const actual = await importActual<typeof import("@/lib/swr")>();
	return {
		...actual,
		useGuildResource: (guildId: string, path: string, options: { fetcher: unknown; enabled?: boolean }) => {
			remote.calls.push({ guildId, path, options });
			return {
				data: remote.data,
				error: remote.error,
				isLoading: remote.isLoading,
				isValidating: false,
				mutate: remote.mutate,
				guildUrl: `/api/servers/${guildId}${path}`,
				redirectToLogin: vi.fn(),
			};
		},
	};
});

const SAMPLE_SUMMARY: ServerSummary = {
	disabledModules: [],
	features: {
		channels: { panelChannelId: null, voiceChannelId: null, hasDjRole: false },
		social: { total: 0, needsAttention: 0 },
		profile: { themePreset: "pink" },
		assets: { count: 0 },
		music: { volume: 10, repeat: "off", related: false },
		welcome: { enabled: false, channelId: null, useImage: true },
		goodbye: { enabled: false, channelId: null, useImage: true },
		birthday: { enabled: false, channelId: null, sendTime: "09:00" },
		rolePanels: { count: 0 },
		ticket: { enabled: false, panelChannelId: null, posted: false, openCount: 0 },
		starboard: { channelId: null, emoji: "⭐", threshold: 3 },
		security: { spam: false, invites: false, trap: false, verify: false },
		jtc: { enabled: false, markerChannelId: null },
		counting: { enabled: false, channelId: null },
		customCommands: { count: 0 },
		scheduledMessages: { active: 0 },
		giveaways: { running: 0 },
		ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
		emojiEnlarge: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
		quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
		commandChannels: { music: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 }, other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 } },
		embedFix: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 0 },
		flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
	},
};

let root: Root;
let element: HTMLDivElement;
let lastResult: ReturnType<typeof useServerSummary> | undefined;

function Probe({ guildId, enabled = true }: { guildId: string; enabled?: boolean }) {
	const result = useServerSummary(guildId, enabled);
	useEffect(() => {
		lastResult = result;
	});
	return null;
}

async function render(node: ReactNode) {
	await act(async () => {
		root.render(node);
	});
}

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	remote.data = undefined;
	remote.error = undefined;
	remote.isLoading = false;
	remote.mutate.mockReset();
	remote.calls.length = 0;
	lastResult = undefined;
	element = document.createElement("div");
	document.body.append(element);
	root = createRoot(element);
});

afterEach(async () => {
	await act(async () => {
		root.unmount();
	});
	element.remove();
	vi.unstubAllGlobals();
});

describe("fetchServerSummary", () => {
	it("유효한 응답은 파싱된 요약을 돌려줘요", async () => {
		vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(SAMPLE_SUMMARY)));
		await expect(fetchServerSummary("/api/servers/123456789012345678/summary")).resolves.toEqual(SAMPLE_SUMMARY);
	});

	it("스키마에 맞지 않으면 재시도 가능한 ApiError를 던져요", async () => {
		vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ broken: true })));
		const err = await fetchServerSummary("/api/servers/123456789012345678/summary").catch((e: unknown) => e);
		expect(err).toBeInstanceOf(ApiError);
		expect((err as ApiError).message).toBe("상태를 불러오지 못했어요.");
		expect((err as ApiError).retryable).toBe(true);
	});
});

describe("useServerSummary", () => {
	it("/summary 경로를 구독하고 data·error·isLoading·patch·reload를 노출해요", async () => {
		remote.data = SAMPLE_SUMMARY;
		await render(<Probe guildId="123456789012345678" />);

		expect(remote.calls.at(-1)).toEqual({
			guildId: "123456789012345678",
			path: "/summary",
			options: { enabled: true, fetcher: fetchServerSummary },
		});
		expect(lastResult?.data).toEqual(SAMPLE_SUMMARY);
		expect(lastResult?.error).toBeNull();
		expect(lastResult?.isLoading).toBe(false);

		lastResult?.reload();
		expect(remote.mutate).toHaveBeenCalledWith();

		lastResult?.patch((prev) => ({ ...prev, disabledModules: ["fun"] }));
		const [updater, opts] = remote.mutate.mock.calls[1];
		expect(opts).toEqual({ revalidate: false });
		expect(updater(SAMPLE_SUMMARY)).toEqual({ ...SAMPLE_SUMMARY, disabledModules: ["fun"] });
		expect(updater(undefined)).toBeUndefined();
	});

	it("enabled가 false면 그대로 전달하고 오류는 ApiError로 정리해요", async () => {
		remote.error = new Error("network");
		await render(<Probe guildId="123456789012345678" enabled={false} />);

		expect(remote.calls.at(-1)?.options.enabled).toBe(false);
		expect(lastResult?.data).toBeNull();
		expect(lastResult?.error).toBeInstanceOf(ApiError);
		expect(lastResult?.error?.message).toBe("상태를 불러오지 못했어요.");
	});
});
