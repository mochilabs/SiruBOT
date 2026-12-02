import type { MetadataRoute } from "next";

import { SIRU_ASSETS } from "@/lib/brand-assets";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "시루봇",
    short_name: "시루봇",
    description: "음악 재생부터 AI 채팅, 서버 관리까지. 시루봇 하나로 Discord를 더 편리하게 즐겨보세요.",
    start_url: "/",
    display: "standalone",
    background_color: "#2b2023",
    theme_color: "#2b2023",
    icons: [
      {
        src: SIRU_ASSETS.peeking,
        sizes: "any",
        type: "image/png",
      },
    ],
  };
}
