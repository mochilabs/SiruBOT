import { REPO } from "@/lib/commit-activity";
import { parsePrTitle } from "@/lib/pull-timeline";

export type ReleaseKind = "major" | "minor" | "patch" | "maintenance" | "preview";

export interface GitHubRelease {
  tag_name: string;
  prerelease: boolean;
  draft?: boolean;
  published_at: string;
  html_url: string;
  body: string | null;
}

export interface Release {
  tag: string;
  kind: ReleaseKind | null;
  publishedAt: string;
  url: string;
  summary: string | null;
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:[-.](.+))?$/;

export function classifyRelease(tag: string, previousTag: string | null, prerelease = false): ReleaseKind | null {
  const match = VERSION.exec(tag);
  if (!match) return prerelease ? "preview" : null;
  const [, major, minor, patch, suffix] = match;
  if (prerelease || /^(rc|beta|alpha)/i.test(suffix ?? "")) return "preview";
  if (/^hotfix/i.test(suffix ?? "")) return "maintenance";

  const previous = previousTag ? VERSION.exec(previousTag) : null;
  if (!previous) return minor === "0" && patch === "0" ? "major" : "patch";
  if (Number(major) > Number(previous[1])) return "major";
  if (Number(minor) > Number(previous[2])) return "minor";
  return "patch";
}

// 본문은 Markdown이라 첫 목록 항목만 텍스트로 뽑아요.
export function summarizeReleaseBody(body: string | null): string | null {
  const line = body?.split("\n").find((value) => /^\s*[-*]\s+/.test(value));
  if (!line) return null;
  const text = line
    .replace(/^\s*[-*]\s+/, "")
    .replace(/\s+by @\S+ in https?:\/\/\S+\s*$/, "")
    .replace(/\*\*|`/g, "")
    .trim();
  return parsePrTitle(text).text || null;
}

export function toReleases(raw: GitHubRelease[]): Release[] {
  const sorted = raw.filter((release) => !release.draft).sort((a, b) => a.published_at.localeCompare(b.published_at));
  let previousStable: string | null = null;
  const releases = sorted.map((release) => {
    const kind = classifyRelease(release.tag_name, previousStable, release.prerelease);
    if (kind !== "preview") previousStable = release.tag_name;
    return {
      tag: release.tag_name,
      kind,
      publishedAt: release.published_at,
      url: release.html_url,
      summary: summarizeReleaseBody(release.body),
    };
  });
  return releases.reverse();
}

export async function fetchReleases(): Promise<Release[]> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, {
    headers: { Accept: "application/vnd.github+json" },
    next: { revalidate: 3600 },
  });
  if (!res.ok) return [];
  return toReleases((await res.json()) as GitHubRelease[]);
}
