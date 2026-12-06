import { describe, expect, it } from "vitest";

import { type GitHubRelease,summarizeReleaseBody, toReleases } from "./releases";

const FIXTURE: [string, string, string][] = [
  ["v5.0.0", "2026-03-01T08:52:14Z", "major"],
  ["v5.0.1", "2026-03-01T10:20:36Z", "patch"],
  ["v5.0.1-hotfix.2", "2026-03-01T12:31:54Z", "maintenance"],
  ["v5.1.0", "2026-03-18T17:32:12Z", "minor"],
  ["v5.1.1-rc1", "2026-04-07T21:31:36Z", "preview"],
  ["v5.1.1-rc2", "2026-04-08T08:46:31Z", "preview"],
  ["v5.1.2", "2026-04-08T19:16:04Z", "patch"],
  ["v5.1.2-hotfix1", "2026-04-09T11:47:11Z", "maintenance"],
  ["v5.1.3", "2026-05-25T15:45:38Z", "patch"],
  ["v5.1.4", "2026-05-25T17:48:13Z", "patch"],
  ["v5.1.41", "2026-06-04T12:35:35Z", "patch"],
  ["v5.2.0", "2026-06-04T13:36:58Z", "minor"],
  ["v5.2.1", "2026-07-27T07:42:34Z", "patch"],
  ["v5.2.11", "2026-07-27T10:45:28Z", "patch"],
  ["v5.2.12", "2026-08-15T10:03:08Z", "patch"],
];

const raw: GitHubRelease[] = FIXTURE.map(([tag_name, published_at]) => ({
  tag_name,
  published_at,
  prerelease: false,
  html_url: "",
  body: null,
}));

describe("toReleases", () => {
  it("classifies the repository's real tags, newest first", () => {
    expect(toReleases(raw).map(({ tag, kind }) => [tag, kind])).toEqual([...FIXTURE].reverse().map(([tag, , kind]) => [tag, kind]));
  });

  it("leaves unparsable tags without a kind", () => {
    expect(toReleases([{ ...raw[0], tag_name: "nightly" }])[0].kind).toBeNull();
  });
});

describe("summarizeReleaseBody", () => {
  it("takes the first list item without author tail or type prefix", () => {
    const body = "## What's Changed\r\n* fix: 재생 오류를 고쳐요 by @someone in https://github.com/a/b/pull/1\r\n";
    expect(summarizeReleaseBody(body)).toBe("재생 오류를 고쳐요");
  });

  it("returns null when there is no list item", () => {
    expect(summarizeReleaseBody("**Full Changelog**: https://example.com")).toBeNull();
  });
});
