import { describe, expect, it } from "vitest";

import { toCommitWeeks } from "./commit-activity";

describe("toCommitWeeks", () => {
  it("buckets commits into Sunday-start weeks by KST date", () => {
    // 2026-12-05는 토요일이고, 11/28 15:00Z는 KST 일요일 11/29예요.
    const weeks = toCommitWeeks(["2026-11-28T15:00:00Z", "2026-12-05T01:00:00Z", "2020-01-01T00:00:00Z"], new Date("2026-12-05T03:00:00Z"));
    expect(weeks).toHaveLength(53);
    expect(weeks[52].days).toEqual([1, 0, 0, 0, 0, 0, 1]);
    expect(new Date(weeks[52].week * 1000).toISOString()).toBe("2026-11-29T00:00:00.000Z");
    expect(weeks.flatMap((week) => week.days).reduce((a, b) => a + b, 0)).toBe(2);
  });
});
