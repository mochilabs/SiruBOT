import { describe, expect, it } from "vitest";

import { normalizeMixerToggles } from "./mixer-settings";

describe("자동 믹스 설정", () => {
  it("자동 믹스를 켜면 크로스페이드도 켜고 다른 값은 보존해요", () => {
    expect(normalizeMixerToggles({ automixEnabled: true, silenceSkip: true }))
      .toEqual({ automixEnabled: true, crossfadeEnabled: true, silenceSkip: true });
  });
  it("크로스페이드를 끄면 함께 끄고, 자동 믹스만 끄면 크로스페이드는 유지해요", () => {
    expect(normalizeMixerToggles({ crossfadeEnabled: false, automixEnabled: true }))
      .toEqual({ crossfadeEnabled: false, automixEnabled: false });
    expect(normalizeMixerToggles({ automixEnabled: false })).toEqual({ automixEnabled: false });
  });
});
