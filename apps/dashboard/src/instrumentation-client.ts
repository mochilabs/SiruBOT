import * as Sentry from "@sentry/nextjs";
import { isVerifyPath } from "@sirubot/utils/verifyLink";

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
  // A replay records the page address, which beforeSend never sees, so the verification page is not recorded.
  integrations: isVerifyPath(window.location.pathname) ? [] : [Sentry.replayIntegration()],
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
  beforeSend: redactVerifyEvent,
  beforeSendSpan: redactVerifySpan,
});

/** Recording stays off after the page is left too: the next records would name where the visitor came from. */
export const onRouterTransitionStart: typeof Sentry.captureRouterTransitionStart = (href, navigationType) => {
  if (isVerifyPath(new URL(href, window.location.href).pathname)) void Sentry.getReplay()?.stop({ flush: false });
  Sentry.captureRouterTransitionStart(href, navigationType);
};
