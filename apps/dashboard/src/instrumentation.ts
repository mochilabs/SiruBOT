import * as Sentry from "@sentry/nextjs";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
    const { assertPrivateDataKey } = await import("@sirubot/utils/privateData");
    assertPrivateDataKey();
    const { assertTokenEncryptionKey } = await import("@/lib/token-store");
    assertTokenEncryptionKey();
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
