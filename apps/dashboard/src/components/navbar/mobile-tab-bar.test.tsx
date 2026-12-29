// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDockSearch } from "./dock-menu";
import { MobileTabBar } from "./mobile-tab-bar";

const mocks = vi.hoisted(() => ({ pathname: "/shards", reduce: false }));
vi.mock("framer-motion", async () => {
	const actual = await vi.importActual<typeof import("framer-motion")>("framer-motion");
	return { ...actual, useReducedMotion: () => mocks.reduce };
});
vi.mock("next/navigation", () => ({
	usePathname: () => mocks.pathname
}));
vi.mock("next/image", () => ({
	// eslint-disable-next-line @next/next/no-img-element
	default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => <img src={src} alt={alt} className={className} />
}));

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render(status: "authenticated" | "unauthenticated" | "loading", user?: { name?: string | null; image?: string | null }) {
	host = document.createElement("div");
	document.body.appendChild(host);
	root = createRoot(host);
	act(() => {
		root!.render(<MobileTabBar status={status} user={user} />);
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
	useDockSearch.setState({ active: false, openMenu: null });
});

describe("MobileTabBar", () => {
	it("메인 메뉴 5개를 순서대로 그려요", () => {
		const el = render("authenticated");
		const links = el.querySelectorAll("a");
		expect(links).toHaveLength(5);
		expect([...links].map((a) => a.querySelector(".truncate")?.textContent)).toEqual(["서버", "재생목록", "차트", "상태", "프로필"]);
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
		const profile = [...el.querySelectorAll("a")].find((a) => a.querySelector(".truncate")?.textContent === "로그인");
		expect(profile?.getAttribute("href")).toContain("/login?callbackUrl=");
	});

	it("활성 배경은 현재 탭에 하나만 그려요", () => {
		mocks.pathname = "/playlists";
		const el = render("authenticated");
		const pills = el.querySelectorAll(".bg-accent");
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
		expect(el.querySelectorAll(".bg-accent")).toHaveLength(1);
	});

	it("프로필 탭은 사용자 아바타를 그리고, 활성일 때 ring을 달아요", () => {
		mocks.pathname = "/profile";
		const el = render("authenticated", { name: "검증", image: "https://cdn.discordapp.com/avatars/1/a.png" });
		const profile = el.querySelector('a[href="/profile"]')!;
		const img = profile.querySelector("img")!;
		expect(img.getAttribute("src")).toContain("cdn.discordapp.com");
		expect(img.className).toContain("ring-2");
	});

	it("사진이 없으면 이름 첫 글자를 보여 줘요", () => {
		const el = render("authenticated", { name: "시루", image: null });
		const profile = el.querySelector('a[href="/profile"]')!;
		expect(profile.querySelector("img")).toBeNull();
		expect(profile.querySelector("span.rounded-full:not(.absolute)")?.textContent).toBe("시");
	});

	it("세션을 불러오는 동안 아바타 자리에 원형 Skeleton을 그려요", () => {
		const el = render("loading");
		const profile = [...el.querySelectorAll("a")].at(-1)!;
		expect(profile.querySelector(".rounded-full.animate-pulse")).not.toBeNull();
	});

	it("독 안에 저장 행 슬롯을 둬요", () => {
		const el = render("authenticated");
		expect(el.querySelector("nav #dock-save-slot")).not.toBeNull();
	});

	it("페이지가 기능 메뉴를 등록하면 서버 탭은 검색, 프로필 탭은 메뉴 버튼이 돼요", () => {
		const openMenu = vi.fn();
		useDockSearch.setState({ active: true, openMenu });
		const el = render("authenticated");
		const menu = el.querySelector<HTMLButtonElement>('button[aria-label="메뉴"]')!;
		expect(el.querySelector('button[aria-label="검색"]')).not.toBeNull();
		expect(el.querySelector('a[href="/profile"]')).toBeNull();
		act(() => menu.click());
		expect(openMenu).toHaveBeenCalledTimes(1);
	});
});
