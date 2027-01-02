import * as Sentry from "@sentry/nextjs";

import { redactVerifyEvent, redactVerifySpan } from "@/lib/sentry-scrub";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment:
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ||
    process.env.SENTRY_ENVIRONMENT ||
    process.env.NODE_ENV ||
    "development",
  release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || process.env.SENTRY_RELEASE,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  beforeSend: redactVerifyEvent,
  beforeSendSpan: redactVerifySpan,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
