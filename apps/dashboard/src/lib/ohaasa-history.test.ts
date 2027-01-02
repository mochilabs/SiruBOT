import type { OhaasaHistoryDay } from "@sirubot/utils/dataApiContract";
import { describe, expect, it } from "vitest";

import { rankSeries, rankSigns, summarizeSign } from "./ohaasa-history";

const days: OhaasaHistoryDay[] = [
  { date: "2026-12-04", ranks: { "01": 1, "02": 12 } },
  { date: "2026-12-05", ranks: { "01": 3, "02": 2 } },
  { date: "2026-12-06", ranks: { "02": 1 } },
];

describe("ohaasa history summaries", () => {
  it("averages a sign and counts first and last places", () => {
    expect(summarizeSign(days, "01")).toMatchObject({ ko: "양자리", days: 2, average: 2, firsts: 1, lasts: 0 });
    expect(summarizeSign(days, "02")).toMatchObject({ days: 3, average: 5, firsts: 1, lasts: 1 });
  });

  it("orders signs by best average and puts signs without data last", () => {
    const ranked = rankSigns(days);
    expect(ranked.slice(0, 2).map((s) => s.code)).toEqual(["01", "02"]);
    expect(ranked[2]?.average).toBeNull();
    expect(ranked).toHaveLength(12);
  });

  it("keeps a gap where a day has no rank for the sign", () => {
    expect(rankSeries(days, "01")).toEqual([
      { date: "2026-12-04", rank: 1, average: 1 },
      { date: "2026-12-05", rank: 3, average: 2 },
      { date: "2026-12-06", rank: null, average: 2 },
    ]);
  });
});
