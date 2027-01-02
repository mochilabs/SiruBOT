import { describe, expect, it } from "vitest";

import { groupByWeek, parsePrTitle, pullKind, toMergedPulls } from "./pull-timeline";

const pull = (number: number, merged_at: string | null, login = "a", title = "fix: x") => ({
  number,
  title,
  merged_at,
  html_url: "",
  user: { login, avatar_url: "" },
});

describe("parsePrTitle", () => {
  it("splits type, scope and text", () => {
    expect(parsePrTitle("feat(bot)!: 대기열 추가 (#12)")).toEqual({ type: "feat", scope: "bot", text: "대기열 추가" });
    expect(parsePrTitle("그냥 제목")).toEqual({ type: null, scope: null, text: "그냥 제목" });
  });

  it("maps types to kinds", () => {
    expect(["feat", "fix", "chore", "refactor", null].map(pullKind)).toEqual(["feature", "fix", "maintenance", "maintenance", "other"]);
  });
});

describe("groupByWeek", () => {
  it("starts weeks on Monday in KST and skips unmerged pulls", () => {
    // 11/29 15:00Z는 KST 월요일 11/30 00:00이에요.
    const weeks = groupByWeek(
      toMergedPulls([pull(1, "2026-11-29T14:59:00Z"), pull(2, "2026-11-29T15:00:00Z", "b"), pull(3, "2026-12-04T08:00:00Z"), pull(4, null)]),
    );
    expect(weeks.map(({ label, pulls, authors }) => [label, pulls.map((p) => p.number), authors])).toEqual([
      ["12월 1주", [3, 2], 2],
      ["11월 4주", [1], 1],
    ]);
  });
});
