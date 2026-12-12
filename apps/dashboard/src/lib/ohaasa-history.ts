import type { OhaasaHistoryDay } from "@sirubot/utils/dataApiContract";

import { ZODIAC_KO } from "@/lib/zodiac";

export const ZODIAC_CODES = Object.keys(ZODIAC_KO);

export interface SignSummary {
  code: string;
  ko: string;
  days: number;
  average: number | null;
  firsts: number;
  lasts: number;
}

export function summarizeSign(days: readonly OhaasaHistoryDay[], code: string): SignSummary {
  let total = 0;
  let count = 0;
  let firsts = 0;
  let lasts = 0;
  for (const day of days) {
    const rank = day.ranks[code];
    if (rank === undefined) continue;
    total += rank;
    count += 1;
    if (rank === 1) firsts += 1;
    if (rank === 12) lasts += 1;
  }
  return { code, ko: ZODIAC_KO[code] ?? code, days: count, average: count ? total / count : null, firsts, lasts };
}

/** Every sign, best average first; signs with no data go last. */
export function rankSigns(days: readonly OhaasaHistoryDay[]): SignSummary[] {
  return ZODIAC_CODES.map((code) => summarizeSign(days, code)).sort(
    (a, b) => (a.average ?? Infinity) - (b.average ?? Infinity) || a.code.localeCompare(b.code),
  );
}

export const ROLLING_WINDOW = 7;

export interface RankPoint {
  date: string;
  rank: number | null;
  /** Mean of the last ROLLING_WINDOW recorded ranks up to this day. */
  average: number | null;
}

export function rankSeries(days: readonly OhaasaHistoryDay[], code: string): RankPoint[] {
  const recent: number[] = [];
  return days.map((day) => {
    const rank = day.ranks[code] ?? null;
    if (rank !== null) {
      recent.push(rank);
      if (recent.length > ROLLING_WINDOW) recent.shift();
    }
    const average = recent.length ? Math.round((recent.reduce((a, b) => a + b, 0) / recent.length) * 10) / 10 : null;
    return { date: day.date, rank, average };
  });
}
