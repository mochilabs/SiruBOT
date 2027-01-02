import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import path from "node:path";

function parseOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function buildContentSecurityPolicyReportOnly(): string {
  const storageOrigin = parseOrigin(process.env.STORAGE_PUBLIC_URL ?? process.env.NEXT_PUBLIC_STORAGE_PUBLIC_URL);
  const sentryOrigin = parseOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN ?? process.env.SENTRY_DSN);
  const isDev = process.env.NODE_ENV !== "production";

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "'wasm-unsafe-eval'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    "https://challenges.cloudflare.com",
  ];

  const imgSrc = [
    "'self'",
    "data:",
    "blob:",
    "https://cdn.discordapp.com",
    ...(storageOrigin ? [storageOrigin] : []),
    "https:",
  ];

  const connectSrc = [
    "'self'",
    "data:",
    "blob:",
    "https://challenges.cloudflare.com",
    "https://cdn.discordapp.com",
    "https://*.sentry.io",
    ...(sentryOrigin ? [sentryOrigin] : []),
    ...(storageOrigin ? [storageOrigin] : []),
  ];

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self' https://discord.com",
    "frame-src 'self' https://challenges.cloudflare.com",
    `script-src ${[...new Set(scriptSrc)].join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${[...new Set(imgSrc)].join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${[...new Set(connectSrc)].join(" ")}`,
    "worker-src 'self' blob:",
  ];

  return directives.join("; ");
}

const nextConfig: NextConfig = {
  transpilePackages: ["@sirubot/prisma"],
  // 모노레포 루트(yarn.lock)로 고정해요. 상위 폴더에 lockfile이 생겨도 감시 범위가 넓어지지 않게 해요.
  turbopack: { root: path.join(__dirname, "../..") },
  reactCompiler: true,
  // CI는 `yarn typecheck`를 먼저 돌리므로 같은 단계의 `next build`에서는 타입 검사를 한 번 건너뛸 수 있어요.
  typescript: { ignoreBuildErrors: process.env.SKIP_NEXT_TYPECHECK === "1" },
  experimental: {
    // 네이티브 React Compiler는 Turbopack 전용이라 webpack(dev)에서는 켜면 오류가 나요. Next도 같은 환경 변수로 검사해요.
    turbopackRustReactCompiler: Boolean(process.env.TURBOPACK),
    // Next 16.4 Turbopack sourcemap 생성 패닉 우회 (두 플래그 모두 비활성화 필요)
    turbopackSourceMaps: false,
    turbopackInputSourceMaps: false,
    agentUpgrade: "security",
    // 기동 시 모든 라우트 번들을 미리 올리면 힙이 ~190MB에서 시작해 256MB 한도의 컨테이너에서 OOM이 나요. 요청 받은 라우트만 올려요.
    preloadEntriesOnStart: false,
  },
  // @sirubot/utils의 런타임 discord.js import 시 @discordjs/ws의 옵셔널 네이티브 의존(zlib-sync) 정적 해석 방지
  serverExternalPackages: ["discord.js", "@discordjs/ws"],
  output: "standalone",
  allowedDevOrigins: ['derisively-gnarliest-samson.ngrok-free.dev', '*.local', '192.168.*.*', '10.*.*.*', '172.16.*.*'],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy-Report-Only", value: buildContentSecurityPolicyReportOnly() },
        ],
      },
      {
        source: "/verify/:path*",
        headers: [
          // 링크 주소 자체가 일회성 토큰이므로 외부 요청에 경로를 노출하지 않아요.
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
      {
        protocol: "https",
        hostname: "i.scdn.co"
      },
      {
        protocol: "https",
        hostname: "*.sndcdn.com"
      },
      {
        protocol: "https",
        hostname: "api.dicebear.com"
      }
    ],
  }
};

export default withSentryConfig(nextConfig, {
  org: "mochilabs-uq",
  project: "sirubot-dashboard",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
});
