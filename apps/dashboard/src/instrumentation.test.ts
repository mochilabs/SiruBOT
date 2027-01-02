import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  assertProductionSecrets: vi.fn(),
  assertPrivateDataKey: vi.fn(),
  assertTokenEncryptionKey: vi.fn(),
}));

vi.mock("../sentry.server.config", () => ({}));
vi.mock("../sentry.edge.config", () => ({}));
vi.mock("@/lib/env", () => ({ assertProductionSecrets: mocks.assertProductionSecrets }));
vi.mock("@sirubot/utils/privateData", () => ({ assertPrivateDataKey: mocks.assertPrivateDataKey }));
vi.mock("@/lib/token-store", () => ({ assertTokenEncryptionKey: mocks.assertTokenEncryptionKey }));

import { register } from "./instrumentation";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("instrumentation register", () => {
  it("runs secret assertions on nodejs runtime outside production build phase", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NEXT_PHASE", "");
    await register();
    expect(mocks.assertProductionSecrets).toHaveBeenCalledOnce();
    expect(mocks.assertPrivateDataKey).toHaveBeenCalledOnce();
    expect(mocks.assertTokenEncryptionKey).toHaveBeenCalledOnce();
  });

  it("skips secret assertions during phase-production-build", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    await register();
    expect(mocks.assertProductionSecrets).not.toHaveBeenCalled();
    expect(mocks.assertPrivateDataKey).not.toHaveBeenCalled();
    expect(mocks.assertTokenEncryptionKey).not.toHaveBeenCalled();
  });

  it("does not run nodejs assertions on edge runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("NEXT_PHASE", "");
    await register();
    expect(mocks.assertProductionSecrets).not.toHaveBeenCalled();
    expect(mocks.assertPrivateDataKey).not.toHaveBeenCalled();
    expect(mocks.assertTokenEncryptionKey).not.toHaveBeenCalled();
  });
});
