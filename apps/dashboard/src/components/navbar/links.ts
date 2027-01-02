import { loginPath } from "@/lib/login-path";

export interface NavLink {
	label: string;
	/** 모바일 독처럼 좁은 칸에서 쓰는 라벨 */
	shortLabel?: string;
	href: string;
	requireAuth?: boolean;
}

export const navLinks: NavLink[] = [
	{ label: "서버", href: "/servers", requireAuth: true },
	{ label: "플레이리스트", shortLabel: "재생목록", href: "/playlists", requireAuth: true },
	{ label: "차트", href: "/track" },
	{ label: "상태", href: "/shards" },
	{ label: "프로필", href: "/profile", requireAuth: true },
];

export function getNavHref(link: NavLink, status: "authenticated" | "unauthenticated" | "loading"): string {
	if (link.requireAuth && status !== "authenticated") {
		return loginPath(link.href);
	}
	return link.href;
}

/** 모바일 독 안에서 저장 행이 그려지는 자리 (SaveBar가 이 요소로 포털해요) */
export const DOCK_SAVE_SLOT_ID = "dock-save-slot";
