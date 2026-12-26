import { beforeEach, describe, expect, it, vi } from "vitest";

import { FALLBACK_TRACKS } from "@/components/home/previews/tracks";
import type { ChartEntry, ChartPeriod } from "@/lib/track-chart";

const { fetchChart } = vi.hoisted(() => ({ fetchChart: vi.fn() }));

vi.mock("next/cache", () => ({ unstable_cache: <T,>(fn: T) => fn }));
vi.mock("@/lib/track-chart", () => ({ fetchChart }));

import { getHomeTopTracks } from "./home-top-tracks";

const entry = (id: string, plays = 10): ChartEntry => ({
  id,
  trackId: id,
  title: `title-${id}`,
  artist: `artist-${id}`,
  thumbnail: id === "nothumb" ? null : `https://img/${id}.jpg`,
  duration: 215_000,
  url: null,
  plays,
  rank: 1,
  rankChange: null,
});

const page = (period: ChartPeriod, ids: string[]) => ({ period, entries: ids.map((id) => entry(id)), totalCount: ids.length, totalPlays: 0, totalPages: 1, currentPage: 1 });

describe("getHomeTopTracks", () => {
  beforeEach(() => {
    fetchChart.mockReset();
  });

  it("uses today's chart when it has five entries", async () => {
    fetchChart.mockResolvedValue(page("today", ["a", "b", "c", "d", "e", "f"]));
    const tracks = await getHomeTopTracks();
    expect(tracks.map((track) => track.title)).toEqual(["title-a", "title-b", "title-c", "title-d", "title-e"]);
    expect(tracks[0]).toMatchObject({ duration: "3:35", thumbnail: "https://img/a.jpg", plays: 10 });
    expect(fetchChart).toHaveBeenCalledTimes(1);
    expect(fetchChart).toHaveBeenCalledWith({ period: "today", query: "", page: 1, isrcOnly: true });
  });

  it("fills from week then all without duplicates", async () => {
    fetchChart
      .mockResolvedValueOnce(page("today", ["a"]))
      .mockResolvedValueOnce(page("week", ["a", "b", "c"]))
      .mockResolvedValueOnce(page("all", ["c", "d", "e", "f"]));
    const tracks = await getHomeTopTracks();
    expect(tracks.map((track) => track.title)).toEqual(["title-a", "title-b", "title-c", "title-d", "title-e"]);
  });

  it("pads with fallback tracks when the chart is short", async () => {
    fetchChart.mockResolvedValue(page("today", ["a", "b"]));
    const tracks = await getHomeTopTracks();
    expect(tracks).toHaveLength(5);
    expect(tracks.slice(0, 2).map((track) => track.title)).toEqual(["title-a", "title-b"]);
    expect(tracks.slice(2).map((track) => track.title)).toEqual(FALLBACK_TRACKS.slice(0, 3).map((track) => track.title));
  });

  it("uses a placeholder thumbnail when the chart has none", async () => {
    fetchChart.mockResolvedValue(page("today", ["nothumb", "b", "c", "d", "e"]));
    const [first] = await getHomeTopTracks();
    expect(first.thumbnail).toMatch(/^\/images\//);
  });

  it("falls back entirely when the database throws", async () => {
    fetchChart.mockRejectedValue(new Error("db down"));
    expect(await getHomeTopTracks()).toEqual(FALLBACK_TRACKS);
  });
});
