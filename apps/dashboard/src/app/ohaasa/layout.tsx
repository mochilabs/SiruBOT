import type { ReactNode } from "react";
import type { Metadata } from "next";

import { markdownAlternates } from "@/lib/markdown-twin";

export const metadata: Metadata = {
  title: "오하아사 순위 기록",
  description: "아사히 TV 오하아사의 별자리 순위를 날마다 모아 둔 기록이에요.",
  alternates: markdownAlternates("/ohaasa"),
};

export default function OhaasaLayout({ children }: { children: ReactNode }) {
  return children;
}
