import { Prisma, type PrismaClient } from '@sirubot/prisma';

const GAME_IDS = ['rps', 'guess'] as const;
export type GameId = (typeof GAME_IDS)[number];

export type GameResult = 'win' | 'loss' | 'draw';

interface RpsStats {
	wins: number;
	losses: number;
	draws: number;
	streak: number;
	best: number;
}

export interface GameRecordsDeps {
	db: PrismaClient;
}

export function createGameRecords({ db }: GameRecordsDeps) {
	// Guess sessions are instance-owned (no module-scope mutable state) and expire on their own.
	const GUESS_SESSION_TTL_MS = 30 * 60_000;
	const GUESS_SESSION_MAX = 5_000;
	const guessSessions = new Map<string, { target: number; attempts: number; expiresAt: number }>();

	function pruneGuessSessions(now: number): void {
		for (const [key, session] of guessSessions) {
			if (session.expiresAt <= now) guessSessions.delete(key);
		}
	}

	function startGuessSession(key: string, target: number, attempts: number): void {
		const now = Date.now();
		pruneGuessSessions(now);
		if (guessSessions.size >= GUESS_SESSION_MAX) {
			const oldest = guessSessions.keys().next().value;
			if (oldest !== undefined) guessSessions.delete(oldest);
		}
		guessSessions.set(key, { target, attempts, expiresAt: now + GUESS_SESSION_TTL_MS });
	}

	function getGuessSession(key: string): { target: number; attempts: number } | null {
		const session = guessSessions.get(key);
		if (!session) return null;
		if (session.expiresAt <= Date.now()) {
			guessSessions.delete(key);
			return null;
		}
		return session;
	}

	function endGuessSession(key: string): void {
		guessSessions.delete(key);
	}

	async function ensureUser(userId: string): Promise<void> {
		await db.user.upsert({
			where: { id: userId },
			create: { id: userId },
			update: {}
		});
	}

	async function recordGameResult(userId: string, game: GameId, result: GameResult, meta?: Prisma.InputJsonValue): Promise<void> {
		await ensureUser(userId);
		await db.gameRecord.create({
			data: { userId, game, result, meta: meta ?? Prisma.DbNull }
		});
	}

	async function getRpsStats(userId: string): Promise<RpsStats> {
		const records = await db.gameRecord.findMany({
			where: { userId, game: 'rps' },
			orderBy: { playedAt: 'desc' },
			take: 5000,
			select: { result: true }
		});

		let wins = 0;
		let losses = 0;
		let draws = 0;
		for (const r of records) {
			if (r.result === 'win') wins += 1;
			else if (r.result === 'loss') losses += 1;
			else if (r.result === 'draw') draws += 1;
		}

		let streak = 0;
		for (const r of records) {
			if (r.result !== 'win') break;
			streak += 1;
		}

		let best = 0;
		let run = 0;
		for (let i = records.length - 1; i >= 0; i -= 1) {
			if (records[i]!.result === 'win') {
				run += 1;
				if (run > best) best = run;
			} else {
				run = 0;
			}
		}

		return { wins, losses, draws, streak, best };
	}

	async function getGuessBest(userId: string): Promise<number | null> {
		const wins = await db.gameRecord.findMany({
			where: { userId, game: 'guess', result: 'win' },
			orderBy: { playedAt: 'desc' },
			take: 1000,
			select: { meta: true }
		});
		let best: number | null = null;
		for (const w of wins) {
			const attempts = (w.meta as { attempts?: unknown } | null)?.attempts;
			if (typeof attempts === 'number' && Number.isInteger(attempts) && attempts > 0) {
				best = best == null ? attempts : Math.min(best, attempts);
			}
		}
		return best;
	}

	return {
		recordGameResult,
		getRpsStats,
		getGuessBest,
		startGuessSession,
		getGuessSession,
		endGuessSession
	};
}

export type GameRecords = ReturnType<typeof createGameRecords>;
