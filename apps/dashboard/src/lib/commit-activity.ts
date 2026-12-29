import { DAY_MS, KST_OFFSET_MS } from "@sirubot/utils/kst";

import type { CommitWeek } from "@/components/contributors/commit-heatmap-grid";
import { parsePrTitle } from "@/lib/pull-timeline";

export const REPO = "mochiLabs/SiruBOT";

export type ReleaseChannel = "main" | "beta";

const DAY_SECONDS = 86400;
const WEEKS = 53;
const MAX_PAGES = 20;

// 주의 시작은 일요일이에요. 날짜는 KST로 나눠요.
export function toCommitWeeks(dates: string[], now: Date): CommitWeek[] {
  const dayOf = (time: number) => Math.floor((time + KST_OFFSET_MS) / DAY_MS);
  const today = dayOf(now.getTime());
  // 1970-01-01은 목요일이에요.
  const firstDay = today - ((today + 4) % 7) - (WEEKS - 1) * 7;
  const weeks = Array.from({ length: WEEKS }, (_, index) => ({ week: (firstDay + index * 7) * DAY_SECONDS, days: [0, 0, 0, 0, 0, 0, 0] }));
  for (const date of dates) {
    const offset = dayOf(new Date(date).getTime()) - firstDay;
    const week = weeks[Math.floor(offset / 7)];
    if (offset >= 0 && week) week.days[offset % 7] += 1;
  }
  return weeks;
}

// stats API는 기본 브랜치만 세서, 브랜치를 고르려면 커밋 목록을 직접 세요.
export async function fetchCommitActivity(channel: ReleaseChannel = "beta"): Promise<CommitWeek[] | null> {
  const now = new Date();
  // 캐시 키가 하루 동안 같도록 날짜까지만 써요.
  const since = new Date(now.getTime() - WEEKS * 7 * DAY_SECONDS * 1000).toISOString().slice(0, 10);
  const fetchPage = (page: number) =>
    fetch(`https://api.github.com/repos/${REPO}/commits?sha=${channel}&since=${since}T00:00:00Z&per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: DAY_SECONDS },
    });

  const first = await fetchPage(1);
  if (!first.ok) return null;
  const lastPage = Number(/[?&]page=(\d+)>; rel="last"/.exec(first.headers.get("link") ?? "")?.[1] ?? 1);
  const rest = await Promise.all(Array.from({ length: Math.min(lastPage, MAX_PAGES) - 1 }, (_, index) => fetchPage(index + 2)));
  if (rest.some((res) => !res.ok)) return null;

  const pages = (await Promise.all([first, ...rest].map((res) => res.json()))) as (GitHubCommit & { parents: unknown[] })[][];
  const dates = pages
    .flat()
    .filter(({ parents }) => parents.length < 2)
    .map(({ commit }) => commit.committer.date);
  return toCommitWeeks(dates, now);
}

export interface RecentCommit {
  sha: string;
  message: string;
  date: string;
  url: string;
}

interface GitHubCommit {
  sha: string;
  html_url: string;
  commit: { message: string; committer: { date: string } };
}

const HANGUL = /[가-힣]/;

// 작업은 beta에 쌓이고 main은 배포 시점에만 갱신돼요.
export async function fetchRecentCommits(): Promise<RecentCommit[]> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/commits?sha=beta&per_page=20`, {
    headers: { Accept: "application/vnd.github+json" },
    next: { revalidate: 3600 },
  });
  if (!res.ok) return [];
  const commits = (await res.json()) as GitHubCommit[];
  return commits
    .map(({ sha, html_url, commit }) => ({ sha, url: html_url, date: commit.committer.date, message: commit.message.split("\n")[0] }))
    .filter(({ message }) => !message.startsWith("Merge ") && HANGUL.test(message))
    .map((commit) => ({ ...commit, message: parsePrTitle(commit.message).text }))
    .slice(0, 12);
}
