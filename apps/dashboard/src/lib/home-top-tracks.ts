import { unstable_cache } from "next/cache";

import { FALLBACK_TRACKS, fmtTime, type PreviewTrack } from "@/components/home/previews/tracks";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { type ChartEntry, type ChartPeriod, fetchChart } from "@/lib/track-chart";

export const HOME_TRACK_COUNT = 5;
const REVALIDATE_SECONDS = 300;
const PERIODS: ChartPeriod[] = ["today", "week", "all"];

const toPreviewTrack = (entry: ChartEntry): PreviewTrack => ({
  title: entry.title,
  artist: entry.artist,
  duration: fmtTime(Math.round(entry.duration / 1000)),
  thumbnail: entry.thumbnail ?? SIRU_ASSETS.avatar,
  plays: entry.plays,
});

export async function loadHomeTopTracks(): Promise<PreviewTrack[]> {
  const seen = new Set<string>();
  const tracks: PreviewTrack[] = [];
  for (const period of PERIODS) {
    const { entries } = await fetchChart({ period, query: "", page: 1, isrcOnly: true });
    for (const entry of entries) {
      if (tracks.length >= HOME_TRACK_COUNT) break;
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      tracks.push(toPreviewTrack(entry));
    }
    if (tracks.length >= HOME_TRACK_COUNT) break;
  }
  return [...tracks, ...FALLBACK_TRACKS.filter((fallback) => !tracks.some((track) => track.title === fallback.title))].slice(0, HOME_TRACK_COUNT);
}

const cachedTopTracks = unstable_cache(loadHomeTopTracks, ["home-top-tracks-isrc"], { revalidate: REVALIDATE_SECONDS });

// 실패는 캐시하지 않도록 캐시 밖에서 잡아요.
export async function getHomeTopTracks(): Promise<PreviewTrack[]> {
  try {
    return await cachedTopTracks();
  } catch {
    return FALLBACK_TRACKS;
  }
}
