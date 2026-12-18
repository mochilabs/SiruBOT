import type { ReactNode } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
	title: "봇 관리자 패널",
	description: "운영자 전용 시스템·데이터 제어 패널",
	robots: { index: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
	return children;
}
