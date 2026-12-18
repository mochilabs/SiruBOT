import type { ReactNode } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "서버",
  description: "시루봇 Discord 서버 관리",
  robots: { index: false },
};

export default function ServersLayout({ children }: { children: ReactNode }) {
  return children;
}
