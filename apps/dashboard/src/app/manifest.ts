import type { MetadataRoute } from "next";

import { SIRU_ASSETS } from "@/lib/brand-assets";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "시루봇",
    short_name: "시루봇",
    description: "음악 재생부터 AI 채팅, 서버 관리까지. 시루봇 하나로 Discord를 더 편리하게 즐겨보세요.",
    start_url: "/",
    display: "standalone",
    background_color: "#1a191b",
    theme_color: "#1a191b",
    icons: [
      {
        src: SIRU_ASSETS.peeking,
        sizes: "any",
        type: "image/png",
      },
    ],
  };
}
