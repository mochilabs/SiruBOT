import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
	db: {
		user: { findUnique: vi.fn() },
		playlist: { count: vi.fn() },
		guildTrackHistory: { count: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
		gameRecord: { findMany: vi.fn(), findFirst: vi.fn() },
		checkin: { findFirst: vi.fn() },
		track: { findMany: vi.fn() },
	},
}));
vi.mock("@/lib/data-api/client", () => ({ fetchDataApi: vi.fn() }));

import { db } from "@/lib/db";
import { bestGuessAttempts, getProfileActivity, getProfileAttendance, getProfileBirthday, summarizeRps } from "@/lib/profile-stats";

const USER = "user-profile-stats";

type RpsRecord = { result: string };
type GuessRecord = { meta: unknown };

function trackRow(duration: number) {
	return { createdAt: new Date("2026-10-01T00:00:00Z"), track: { title: "곡", artist: "가수", duration } };
}

function mockAggregates(options: { listenCount: number; requestedCount: number; rpsCount: number; guessCount: number }) {
	vi.mocked(db.user.findUnique).mockResolvedValue({ birthMonth: 5, birthDay: 12 } as never);
	vi.mocked(db.playlist.count).mockResolvedValue(7);
	vi.mocked(db.guildTrackHistory.count).mockResolvedValue(options.requestedCount);
	vi.mocked(db.guildTrackHistory.findMany).mockResolvedValue(
		Array.from({ length: options.listenCount }, () => trackRow(60_000)) as never,
	);
	vi.mocked(db.guildTrackHistory.groupBy).mockResolvedValue([] as never);
	vi.mocked(db.gameRecord.findMany).mockImplementation((async (args: { where: { game: string } }) => {
		if (args.where.game === "rps") {
			return Array.from({ length: options.rpsCount }, (_, i): RpsRecord => ({
				result: i % 3 === 2 ? "loss" : "win",
			})) as never;
		}
		return Array.from({ length: options.guessCount }, (_, i): GuessRecord => ({ meta: { attempts: i + 1 } })) as never;
	}) as never);
	vi.mocked(db.gameRecord.findFirst).mockResolvedValue({ meta: { streak: 3, day: "2026-10-20" } } as never);
}

beforeEach(() => {
	vi.mocked(db.user.findUnique).mockReset();
	vi.mocked(db.playlist.count).mockReset();
	vi.mocked(db.guildTrackHistory.count).mockReset();
	vi.mocked(db.guildTrackHistory.findMany).mockReset();
	vi.mocked(db.guildTrackHistory.groupBy).mockReset();
	vi.mocked(db.gameRecord.findMany).mockReset();
	vi.mocked(db.gameRecord.findFirst).mockReset();
	vi.mocked(db.checkin.findFirst).mockReset().mockResolvedValue(null);
});

describe("getProfileBirthday", () => {
	it("생일이 있으면 별자리를 같이 돌려요", async () => {
		vi.mocked(db.user.findUnique).mockResolvedValue({ birthMonth: 5, birthDay: 12 } as never);
		await expect(getProfileBirthday(USER)).resolves.toEqual({ month: 5, day: 12, zodiac: { code: "02", ko: "황소자리" } });
	});

	it("생일이 없으면 별자리도 없어요", async () => {
		vi.mocked(db.user.findUnique).mockResolvedValue(null as never);
		await expect(getProfileBirthday(USER)).resolves.toEqual({ month: null, day: null, zodiac: null });
	});
});

describe("getProfileActivity", () => {
	it("한도 미달이면 집계 수치를 그대로 돌리고 sampled 플래그는 꺼져요", async () => {
		mockAggregates({ listenCount: 3, requestedCount: 3, rpsCount: 3, guessCount: 3 });

		const stats = await getProfileActivity(USER);

		expect(stats.music).toMatchObject({ playlistCount: 7, requestedCount: 3, listenMs: 180_000, listenSampled: false });
		expect(stats.games.rps).toEqual({ wins: 2, losses: 1, draws: 0, bestStreak: 2 });
		expect(stats.games.guessBest).toBe(1);
		expect(stats.games.rpsSampled).toBe(false);
		expect(stats.games.guessSampled).toBe(false);
		expect(stats.attendance).toMatchObject({ streak: 0, guildId: null });
	});

	it("표본 한도(RPS 5000 · GUESS 1000)에 걸리면 sampled 플래그가 켜져요", async () => {
		mockAggregates({ listenCount: 3, requestedCount: 9, rpsCount: 5_000, guessCount: 1_000 });

		const stats = await getProfileActivity(USER);

		expect(stats.music.listenSampled).toBe(true);
		expect(stats.games.rpsSampled).toBe(true);
		expect(stats.games.guessSampled).toBe(true);
		expect(stats.games.guessBest).toBe(1);
	});
});

describe("profile stat helpers", () => {
	it("counts rps results and the longest win run from oldest to newest", () => {
		expect(summarizeRps(["win", "win", "loss", "win", "win", "win", "draw"])).toEqual({ wins: 5, losses: 1, draws: 1, bestStreak: 3 });
		expect(summarizeRps([])).toBeNull();
	});

	it("keeps the fewest valid guess attempts", () => {
		expect(bestGuessAttempts([{ attempts: 4 }, { attempts: 2 }, { attempts: 0 }, { attempts: 1.5 }, null])).toBe(2);
		expect(bestGuessAttempts([{}])).toBeNull();
	});
});

describe("getProfileAttendance", () => {
	const at = (day: string, streak: number, guildId = "g1") => ({ guildId, streak, day: new Date(`${day}T00:00:00Z`) });
	beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-27T03:00:00Z") }));
	afterEach(() => vi.useRealTimers());

	it("reads the longest streak still going, with its server", async () => {
		vi.mocked(db.checkin.findFirst).mockResolvedValueOnce(at("2026-12-26", 12) as never).mockResolvedValueOnce(at("2026-12-27", 1, "g2") as never);
		await expect(getProfileAttendance(USER)).resolves.toEqual({ checkedInToday: true, streak: 12, guildId: "g1" });
	});

	it("is zero once every streak is broken", async () => {
		vi.mocked(db.checkin.findFirst).mockResolvedValueOnce(null).mockResolvedValueOnce(at("2026-12-01", 9) as never);
		await expect(getProfileAttendance(USER)).resolves.toEqual({ checkedInToday: false, streak: 0, guildId: null });
	});

	it("falls back to the record from before servers were kept apart", async () => {
		vi.mocked(db.checkin.findFirst).mockResolvedValue(null);
		vi.mocked(db.gameRecord.findFirst).mockResolvedValue({ meta: { streak: 3, day: "2026-12-26" } } as never);
		await expect(getProfileAttendance(USER)).resolves.toEqual({ checkedInToday: false, streak: 3, guildId: null });
	});
});
