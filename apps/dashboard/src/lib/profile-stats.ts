import { activeStreak, parseLegacyCheckin } from "@sirubot/utils/checkin";
import { DAY_MS, kstDay } from "@sirubot/utils/kst";

import { fetchDataApi } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { getZodiac, type ZodiacInfo } from "@/lib/zodiac";

export interface ProfileBirthday {
  month: number | null;
  day: number | null;
  zodiac: ZodiacInfo | null;
}

export interface ProfileHoroscope {
  date: string;
  rank: number;
  content: string;
  translated: boolean;
}

interface OhaasaDailyResponse {
  date: string;
  translated: boolean;
  horoscopes: Array<{ rank: number; zodiacCode: string; content: string }>;
}

export async function fetchProfileHoroscope(zodiac: ZodiacInfo): Promise<ProfileHoroscope | null> {
  const data = await fetchDataApi<OhaasaDailyResponse>("/v1/ohaasa");
  const mine = data?.horoscopes?.find((h) => h.zodiacCode === zodiac.code);
  if (!data || !mine) return null;
  return { date: data.date, rank: mine.rank, content: mine.content, translated: data.translated };
}

export async function getProfileBirthday(userId: string): Promise<ProfileBirthday> {
  const profile = await db.user.findUnique({
    where: { id: userId },
    select: { birthMonth: true, birthDay: true },
  });
  const month = profile?.birthMonth ?? null;
  const day = profile?.birthDay ?? null;
  return { month, day, zodiac: month != null && day != null ? getZodiac(month, day) : null };
}

export interface ProfileTopTrack {
  title: string;
  artist: string;
  count: number;
  thumbnail: string | null;
  url: string | null;
}

export interface ProfileMusicStats {
  playlistCount: number;
  requestedCount: number;
  listenMs: number;
  listenSampled: boolean;
  topTracks: ProfileTopTrack[];
}

export interface ProfileRpsStats {
  wins: number;
  losses: number;
  draws: number;
  bestStreak: number;
}

export interface ProfileGamesStats {
  rps: ProfileRpsStats | null;
  guessBest: number | null;
  rpsSampled?: boolean;
  guessSampled?: boolean;
}

export interface ProfileAttendance {
  checkedInToday: boolean;
  streak: number;
  /** Where the streak is. Null without one, and for a record from before servers were kept apart. */
  guildId: string | null;
}

export interface ProfileActivity {
  music: ProfileMusicStats;
  games: ProfileGamesStats;
  attendance: ProfileAttendance;
}

const LISTEN_SAMPLE_LIMIT = 500;
const RPS_SAMPLE_LIMIT = 5000;
const GUESS_SAMPLE_LIMIT = 1000;
const TOP_TRACK_COUNT = 5;

/** `results` newest first, as the query returns them; the streak is counted oldest to newest. */
export function summarizeRps(results: readonly string[]): ProfileRpsStats | null {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const result of results) {
    if (result === "win") wins += 1;
    else if (result === "loss") losses += 1;
    else if (result === "draw") draws += 1;
  }
  if (wins + losses + draws === 0) return null;

  let bestStreak = 0;
  let run = 0;
  for (let i = results.length - 1; i >= 0; i -= 1) {
    run = results[i] === "win" ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
  }
  return { wins, losses, draws, bestStreak };
}

export function bestGuessAttempts(metas: readonly unknown[]): number | null {
  let best: number | null = null;
  for (const meta of metas) {
    const attempts = (meta as { attempts?: unknown } | null)?.attempts;
    if (typeof attempts === "number" && Number.isInteger(attempts) && attempts > 0) {
      best = best == null ? attempts : Math.min(best, attempts);
    }
  }
  return best;
}

/** The server with the longest streak still going. Before the first per-server check-in, the old shared record. */
export async function getProfileAttendance(userId: string): Promise<ProfileAttendance> {
  const today = kstDay();
  const [longest, latest] = await Promise.all([
    db.checkin.findFirst({
      where: { userId, day: { gte: new Date(today.getTime() - DAY_MS) } },
      orderBy: [{ streak: "desc" }, { day: "desc" }],
      select: { guildId: true, day: true, streak: true },
    }),
    db.checkin.findFirst({ where: { userId }, orderBy: { day: "desc" }, select: { day: true } }),
  ]);
  if (latest) {
    return { checkedInToday: latest.day.getTime() === today.getTime(), streak: longest?.streak ?? 0, guildId: longest?.guildId ?? null };
  }
  const record = await db.gameRecord.findFirst({
    where: { userId, game: "attendance" },
    orderBy: { playedAt: "desc" },
    select: { meta: true },
  });
  const legacy = parseLegacyCheckin(record?.meta);
  return { checkedInToday: legacy?.day.getTime() === today.getTime(), streak: activeStreak(legacy, today), guildId: null };
}

async function fetchTopTracks(trackIds: string[], counts: Map<string, number>): Promise<ProfileTopTrack[]> {
  if (trackIds.length === 0) return [];
  const tracks = await db.track.findMany({
    where: { id: { in: trackIds } },
    select: { id: true, title: true, artist: true, thumbnail: true, url: true },
  });
  const byId = new Map(tracks.map((t) => [t.id, t]));
  return trackIds.map((id) => {
    const track = byId.get(id);
    return {
      title: track?.title ?? "알 수 없음",
      artist: track?.artist ?? "",
      count: counts.get(id) ?? 0,
      thumbnail: track?.thumbnail ?? null,
      url: track?.url ?? null,
    };
  });
}

export async function getProfileActivity(userId: string): Promise<ProfileActivity> {
  const [playlistCount, requestedCount, listenSample, topGroups, rpsRecords, guessWins, attendance] = await Promise.all([
    db.playlist.count({ where: { userId } }),
    db.guildTrackHistory.count({ where: { userId } }),
    db.guildTrackHistory.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: LISTEN_SAMPLE_LIMIT,
      select: { track: { select: { duration: true } } },
    }),
    db.guildTrackHistory.groupBy({
      by: ["trackId"],
      where: { userId },
      _count: { trackId: true },
      orderBy: { _count: { trackId: "desc" } },
      take: TOP_TRACK_COUNT,
    }),
    db.gameRecord.findMany({
      where: { userId, game: "rps" },
      orderBy: { playedAt: "desc" },
      take: RPS_SAMPLE_LIMIT,
      select: { result: true },
    }),
    db.gameRecord.findMany({
      where: { userId, game: "guess", result: "win" },
      orderBy: { playedAt: "desc" },
      take: GUESS_SAMPLE_LIMIT,
      select: { meta: true },
    }),
    getProfileAttendance(userId),
  ]);

  const topTracks = await fetchTopTracks(
    topGroups.map((g) => g.trackId),
    new Map(topGroups.map((g) => [g.trackId, g._count.trackId])),
  );

  return {
    music: {
      playlistCount,
      requestedCount,
      listenMs: listenSample.reduce((acc, h) => acc + (h.track?.duration ?? 0), 0),
      listenSampled: requestedCount > listenSample.length,
      topTracks,
    },
    games: {
      rps: summarizeRps(rpsRecords.map((r) => r.result)),
      guessBest: bestGuessAttempts(guessWins.map((w) => w.meta)),
      rpsSampled: rpsRecords.length >= RPS_SAMPLE_LIMIT,
      guessSampled: guessWins.length >= GUESS_SAMPLE_LIMIT,
    },
    attendance,
  };
}
