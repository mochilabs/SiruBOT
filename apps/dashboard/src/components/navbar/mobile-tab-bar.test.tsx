// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MobileTabBar } from "./mobile-tab-bar";

const mocks = vi.hoisted(() => ({ pathname: "/shards", reduce: false }));
vi.mock("framer-motion", async () => {
	const actual = await vi.importActual<typeof import("framer-motion")>("framer-motion");
	return { ...actual, useReducedMotion: () => mocks.reduce };
});
vi.mock("next/navigation", () => ({
	usePathname: () => mocks.pathname
}));

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render(status: "authenticated" | "unauthenticated" | "loading") {
	host = document.createElement("div");
	document.body.appendChild(host);
	root = createRoot(host);
	act(() => {
		root!.render(<MobileTabBar status={status} />);
	});
	return host;
}

beforeEach(() => {
	mocks.reduce = false;
	mocks.pathname = "/shards";
});

afterEach(() => {
	act(() => root?.unmount());
	host?.remove();
	root = null;
	host = null;
});

describe("MobileTabBar", () => {
	it("메인 메뉴 5개를 같은 폭의 칸으로 그려요", () => {
		const el = render("authenticated");
		const links = el.querySelectorAll("a");
		expect(links).toHaveLength(5);
		expect([...links].map((a) => a.textContent)).toEqual(["서버", "플레이리스트", "차트", "프로필", "상태"]);
	});

	it("현재 경로의 탭에만 aria-current를 달아요", () => {
		mocks.pathname = "/track";
		const el = render("authenticated");
		const current = el.querySelectorAll('a[aria-current="page"]');
		expect(current).toHaveLength(1);
		expect(current[0]?.getAttribute("href")).toBe("/track");
	});

	it("로그인하지 않으면 보호된 탭이 로그인 경로로 가요", () => {
		mocks.pathname = "/shards";
		const el = render("unauthenticated");
		const profile = [...el.querySelectorAll("a")].find((a) => a.textContent === "프로필");
		expect(profile?.getAttribute("href")).toContain("/api/auth/signin");
	});

	it("활성 배경은 현재 탭에 하나만 그려요", () => {
		mocks.pathname = "/playlists";
		const el = render("authenticated");
		const pills = el.querySelectorAll(".bg-primary-control\\/15");
		expect(pills).toHaveLength(1);
		expect(pills[0]?.closest("a")?.getAttribute("aria-current")).toBe("page");
	});

	it("활성 탭만 굵게 표시해요", () => {
		mocks.pathname = "/servers";
		const el = render("authenticated");
		const links = [...el.querySelectorAll("a")];
		const active = links.filter((a) => a.className.includes("font-semibold"));
		const inactive = links.filter((a) => a.className.includes("font-medium"));
		expect(active).toHaveLength(1);
		expect(active[0]?.getAttribute("href")).toBe("/servers");
		expect(inactive).toHaveLength(4);
	});

	it("모션 줄이기에서도 탭과 활성 배경을 그대로 그려요", () => {
		mocks.reduce = true;
		mocks.pathname = "/track";
		const el = render("authenticated");
		expect(el.querySelectorAll("a")).toHaveLength(5);
		expect(el.querySelectorAll('a[aria-current="page"]')).toHaveLength(1);
		expect(el.querySelectorAll(".bg-primary-control\\/15")).toHaveLength(1);
	});
});
