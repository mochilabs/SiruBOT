import * as Sentry from "@sentry/nextjs";
import { ERROR_CODE_TAG } from "@sirubot/utils/errorCode";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { assertProductionSecrets } = await import("@/lib/env");
      assertProductionSecrets();
      const { assertPrivateDataKey } = await import("@sirubot/utils/privateData");
      assertPrivateDataKey();
      const { assertTokenEncryptionKey } = await import("@/lib/token-store");
      assertTokenEncryptionKey();
    }
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

// The 500 screen shows Next's digest as the error code; tag it so that code finds this event in Sentry.
export const onRequestError: typeof Sentry.captureRequestError = (error, request, context) => {
  const digest = typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;
  Sentry.withScope((scope) => {
    if (digest) scope.setTag(ERROR_CODE_TAG, digest);
    Sentry.captureRequestError(error, request, context);
  });
};
