import * as Sentry from "@sentry/nextjs";
import { maskVerifyLinks } from "@sirubot/utils/verifyLink";

import { redactVerifySpan } from "./src/lib/sentry-scrub";

// Edge runtime can't import the node-only shared scrubber, so keep this small equivalent in sync with it.
const SECRET_KEY_PATTERN = /(authoriz|token|secret|passw|api[-_]?key|credential)/i;

function scrub(value: unknown, depth = 0): unknown {
  if (depth > 6) return value;
  if (typeof value === "string") {
    return maskVerifyLinks(value)
      .replace(/(Bearer\s+)\S+/gi, "$1[redacted]")
      .replace(/([?&](?:token|key|api_key|apikey|access_token|refresh_token|secret|client_secret|sig|signature|password)=)[^&\s"']+/gi, "$1[redacted]")
      .replace(/(https:\/\/[^\s"'?#]*?\/webhooks\/\d+\/)[^\s"'?#]+/gi, "$1[redacted]");
  }
  if (Array.isArray(value)) return value.map((item) => scrub(item, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SECRET_KEY_PATTERN.test(key) ? "[redacted]" : scrub(item, depth + 1);
    }
    return out;
  }
  return value;
}

Sentry.init({
  dsn: process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "development",
  release: process.env.SENTRY_RELEASE ?? process.env.VERSION,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  beforeSend: (event) => scrub(event) as typeof event,
  beforeSendSpan: redactVerifySpan,
});
