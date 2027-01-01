import { afterEach, describe, expect, it, vi } from "vitest";

const touched = new Map<string, string | undefined>();

function setEnv(key: string, value: string | undefined): void {
  if (!touched.has(key)) touched.set(key, process.env[key]);
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

afterEach(() => {
  for (const [key, value] of touched) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  touched.clear();
  vi.resetModules();
});

async function loadHeaderRules() {
  const mod = await import("./next.config");
  const config = mod.default;
  expect(typeof config.headers).toBe("function");
  return config.headers!();
}

function headerMap(headers: Array<{ key: string; value: string }>) {
  return new Map(headers.map((entry) => [entry.key, entry.value]));
}

describe("next.config security headers", () => {
  it("sets global security headers and CSP-Report-Only", async () => {
    setEnv("NODE_ENV", "production");
    setEnv("STORAGE_PUBLIC_URL", "https://cdn.siru.life");

    const rules = await loadHeaderRules();
    const globalRule = rules.find((rule) => rule.source === "/:path*");
    expect(globalRule).toBeDefined();

    const map = headerMap(globalRule!.headers);
    expect(map.get("X-Frame-Options")).toBe("DENY");
    expect(map.get("X-Content-Type-Options")).toBe("nosniff");
    expect(map.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(map.get("Permissions-Policy")).toContain("camera=()");
    expect(map.get("Permissions-Policy")).toContain("microphone=()");
    expect(map.get("Permissions-Policy")).toContain("geolocation=()");

    const csp = map.get("Content-Security-Policy-Report-Only") ?? "";
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain("form-action 'self' https://discord.com");
    expect(csp).toContain("https://cdn.discordapp.com");
    expect(csp).toContain("https://cdn.siru.life");
    expect(csp).toContain("https://*.sentry.io");
  });

  it("overrides Referrer-Policy to no-referrer on /verify/:path*", async () => {
    const rules = await loadHeaderRules();
    const verifyRule = rules.find((rule) => rule.source === "/verify/:path*");
    expect(verifyRule).toBeDefined();
    expect(headerMap(verifyRule!.headers).get("Referrer-Policy")).toBe("no-referrer");
  });
});
