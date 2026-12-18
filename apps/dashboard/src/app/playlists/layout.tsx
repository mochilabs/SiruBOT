import type { ReactNode } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "플레이리스트",
  description: "내 음악 플레이리스트 관리",
  robots: { index: false },
};

export default function PlaylistsLayout({ children }: { children: ReactNode }) {
  return children;
}
