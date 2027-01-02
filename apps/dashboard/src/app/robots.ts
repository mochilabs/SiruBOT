import type { MetadataRoute } from "next";

const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // A named group replaces "*" for that crawler, so Discord keeps reading the embed JSON.
      { userAgent: "Discordbot", allow: "/" },
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/embeds/", "/invite/redirect", "/profile", "/servers", "/player", "/verify"],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
