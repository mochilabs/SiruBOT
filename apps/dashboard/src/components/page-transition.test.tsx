// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useNavPendingStore } from "@/store/use-nav-pending-store";

import { NAV_SKELETON_DELAY_MS, PageTransition } from "./page-transition";

const mocks = vi.hoisted(() => ({
	pathname: "/shards",
	skeleton: (name: string) => ({ default: () => <div data-testid={name} /> }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("next/link", () => ({ useLinkStatus: () => ({ pending: false }) }));

vi.mock("@/app/shards/loading", () => mocks.skeleton("shards"));
vi.mock("@/app/track/loading", () => mocks.skeleton("track"));
vi.mock("@/app/profile/loading", () => mocks.skeleton("profile"));
vi.mock("@/app/playlists/loading", () => mocks.skeleton("playlists"));
vi.mock("@/app/servers/(list)/loading", () => mocks.skeleton("servers-list"));
vi.mock("@/app/servers/[id]/loading", () => mocks.skeleton("server-dashboard"));
vi.mock("@/app/player/[id]/loading", () => mocks.skeleton("player"));

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render() {
	host = document.createElement("div");
	document.body.appendChild(host);
	root = createRoot(host);
	act(() => {
		root!.render(
			<PageTransition>
				<p data-testid="page">현재 페이지</p>
			</PageTransition>,
		);
	});
	return host;
}

function setPending(href: string | null) {
	act(() => {
		if (href) useNavPendingStore.getState().setPending(href, true);
		else useNavPendingStore.setState({ pendingHref: null });
	});
}

const pageHidden = () => host!.querySelector<HTMLElement>('[data-testid="page"]')!.parentElement!.hidden;

beforeEach(() => {
	vi.useFakeTimers();
	mocks.pathname = "/shards";
	useNavPendingStore.setState({ pendingHref: null, pillHref: null });
});

afterEach(() => {
	act(() => root?.unmount());
	host?.remove();
	root = null;
	host = null;
	vi.useRealTimers();
});

describe("PageTransition", () => {
	it("지연 시간 전에는 스켈레톤 없이 현재 페이지를 보여줘요", () => {
		const el = render();
		setPending("/track");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS - 1);
		});
		expect(el.querySelector('[data-testid="track"]')).toBeNull();
		expect(pageHidden()).toBe(false);
	});

	it("지연 시간이 지나면 현재 페이지를 숨기고 스켈레톤을 보여줘요", () => {
		const el = render();
		setPending("/track");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS);
		});
		expect(el.querySelector('[data-testid="track"]')).not.toBeNull();
		expect(pageHidden()).toBe(true);
	});

	it("대기가 끝나면 스켈레톤이 사라지고 페이지가 다시 보여요", () => {
		const el = render();
		setPending("/track");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS);
		});
		setPending(null);
		expect(el.querySelector('[data-testid="track"]')).toBeNull();
		expect(pageHidden()).toBe(false);
	});

	it("지연 안에 끝난 이동은 스켈레톤을 띄우지 않아요", () => {
		const el = render();
		setPending("/track");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS - 20);
		});
		setPending(null);
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS);
		});
		expect(el.querySelector('[data-testid="track"]')).toBeNull();
	});

	it("대기 경로가 현재 경로와 같으면 스켈레톤을 띄우지 않아요", () => {
		const el = render();
		setPending("/shards");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS * 2);
		});
		expect(el.querySelector('[data-testid="shards"]')).toBeNull();
		expect(pageHidden()).toBe(false);
	});

	it("/servers와 /servers/123은 서로 다른 스켈레톤을 골라요", () => {
		const el = render();
		setPending("/servers");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS);
		});
		expect(el.querySelector('[data-testid="servers-list"]')).not.toBeNull();
		expect(el.querySelector('[data-testid="server-dashboard"]')).toBeNull();

		setPending("/servers/123");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS);
		});
		expect(el.querySelector('[data-testid="server-dashboard"]')).not.toBeNull();
		expect(el.querySelector('[data-testid="servers-list"]')).toBeNull();
	});

	it("/player/123은 플레이어 스켈레톤을 골라요", () => {
		const el = render();
		setPending("/player/123");
		act(() => {
			vi.advanceTimersByTime(NAV_SKELETON_DELAY_MS);
		});
		expect(el.querySelector('[data-testid="player"]')).not.toBeNull();
	});
});
