import { KST_OFFSET_MS } from "@sirubot/utils/kst";

import { REPO } from "@/lib/commit-activity";

export type PullKind = "feature" | "fix" | "maintenance" | "other";

export interface GitHubPull {
  number: number;
  title: string;
  merged_at: string | null;
  html_url: string;
  user: { login: string; avatar_url: string } | null;
}

export interface MergedPull {
  number: number;
  title: string;
  kind: PullKind;
  mergedAt: string;
  url: string;
  login: string;
  avatarUrl: string;
}

export interface PullWeek {
  key: string;
  label: string;
  pulls: MergedPull[];
  authors: number;
}

const CONVENTIONAL = /^(\w+)(?:\(([^)]*)\))?!?:\s*/;
const MAINTENANCE = new Set(["chore", "refactor", "ci", "docs", "build", "test", "perf", "style", "revert"]);
const DAY = 24 * 60 * 60 * 1000;

export function parsePrTitle(title: string) {
  const match = CONVENTIONAL.exec(title);
  const text = title.slice(match?.[0].length ?? 0).replace(/\s*\(#\d+\)$/, "");
  return { type: match?.[1].toLowerCase() ?? null, scope: match?.[2] ?? null, text };
}

export function pullKind(type: string | null): PullKind {
  if (type === "feat") return "feature";
  if (type === "fix") return "fix";
  return type && MAINTENANCE.has(type) ? "maintenance" : "other";
}

// KST로 옮긴 Date는 getUTC*로만 읽어요.
const toKst = (iso: string) => new Date(new Date(iso).getTime() + KST_OFFSET_MS);

const pad = (value: number) => String(value).padStart(2, "0");

export function formatKstDate(iso: string) {
  const date = toKst(iso);
  return `${date.getUTCFullYear()}.${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())}`;
}

export function formatKstDateTime(iso: string) {
  const date = toKst(iso);
  return `${pad(date.getUTCMonth() + 1)}.${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function weekOf(iso: string) {
  const date = toKst(iso);
  const monday = new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY);
  // 주는 목요일이 속한 달로 세요.
  const thursday = new Date(monday.getTime() + 3 * DAY);
  return {
    key: monday.toISOString().slice(0, 10),
    label: `${thursday.getUTCMonth() + 1}월 ${Math.ceil(thursday.getUTCDate() / 7)}주`,
  };
}

export function toMergedPulls(raw: GitHubPull[]): MergedPull[] {
  return raw
    .flatMap(({ number, title, merged_at, html_url, user }) => {
      if (!merged_at || !user) return [];
      const { type, text } = parsePrTitle(title);
      return [{ number, title: text, kind: pullKind(type), mergedAt: merged_at, url: html_url, login: user.login, avatarUrl: user.avatar_url }];
    })
    .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt));
}

export function groupByWeek(pulls: MergedPull[]): PullWeek[] {
  const weeks = new Map<string, PullWeek>();
  for (const pull of pulls) {
    const { key, label } = weekOf(pull.mergedAt);
    const week = weeks.get(key) ?? { key, label, pulls: [], authors: 0 };
    week.pulls.push(pull);
    weeks.set(key, week);
  }
  return [...weeks.values()].map((week) => ({ ...week, authors: new Set(week.pulls.map((pull) => pull.login)).size }));
}

export async function fetchMergedPulls(): Promise<MergedPull[]> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/pulls?state=closed&base=beta&sort=created&direction=desc&per_page=100`, {
    headers: { Accept: "application/vnd.github+json" },
    next: { revalidate: 3600 },
  });
  if (!res.ok) return [];
  return toMergedPulls((await res.json()) as GitHubPull[]);
}
