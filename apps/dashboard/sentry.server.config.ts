import * as Sentry from "@sentry/nextjs";
import { scrubSecrets } from "@sirubot/utils/sentry";

import { redactVerifySpan } from "./src/lib/sentry-scrub";

Sentry.init({
  dsn: process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "development",
  release: process.env.SENTRY_RELEASE ?? process.env.VERSION,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  beforeSend: (event) => scrubSecrets(event),
  beforeSendSpan: redactVerifySpan,
});
