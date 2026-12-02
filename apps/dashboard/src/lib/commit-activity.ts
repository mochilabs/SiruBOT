import type { CommitWeek } from "@/components/contributors/commit-heatmap-grid";

export const REPO = "mochiLabs/SiruBOT";

// GitHub stats API는 첫 요청에 202(계산 중)를 반환할 수 있어 대기 후 재시도 (2회 실패 시 fail-open)
export async function fetchCommitActivity(): Promise<CommitWeek[] | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`https://api.github.com/repos/${REPO}/stats/commit_activity`, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 86400 },
    });
    if (res.status === 202) {
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, 1500);
      await promise;
      continue;
    }
    if (!res.ok) return null;
    const weeks = (await res.json()) as CommitWeek[];
    if (Array.isArray(weeks) && weeks.length > 0) return weeks;
    return null;
  }
  return null;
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
    .filter(({ message }) => !message.startsWith("Merge "))
    .slice(0, 12);
}
