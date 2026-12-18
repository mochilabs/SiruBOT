import type { ReactNode } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "내 프로필",
  description: "Discord 프로필 및 이용 통계",
  robots: { index: false },
};

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return children;
}
