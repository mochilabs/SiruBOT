import { describe, expect, it, vi } from 'vitest';
import { createGuildPurgeDeps, purgeGuildData, runDataRetention, type GuildPurgeDeps, type RetentionDb } from './dataRetention.ts';

const GUILD = '100000000000000001';
const NOW = new Date('2026-12-06T00:00:00Z');

function makeDb(overrides: { lifecycle?: { guildId: string }[] } = {}) {
	const deleteMany = () => vi.fn(async (_args: unknown) => ({ count: 1 }));
	const db = {
		$transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
		guild: { deleteMany: deleteMany() },
		guildAsset: { findMany: vi.fn(async () => [{ bucket: 'guild-assets', key: `${GUILD}/a.png` }]) },
		ticket: { findMany: vi.fn(async () => [{ transcriptKey: `${GUILD}/t.json.gz` }]) },
		channelChatHistory: { deleteMany: deleteMany() },
		ttsUserSetting: { deleteMany: deleteMany() },
		ttsPronunciation: { deleteMany: deleteMany() },
		scheduledJob: { findMany: vi.fn(async () => [] as { id: string }[]), deleteMany: deleteMany() },
		socialSubscription: { deleteMany: deleteMany() },
		socialEventLog: { findMany: vi.fn(async () => [] as { id: string }[]), deleteMany: deleteMany() },
		securityIncident: { deleteMany: deleteMany() },
		verifySession: { deleteMany: deleteMany() },
		guildLifecycle: {
			findMany: vi.fn(async () => overrides.lifecycle ?? []),
			updateMany: vi.fn(async () => ({ count: 1 }))
		}
	};
	return db;
}

function makeDeps(overrides: Partial<GuildPurgeDeps> = {}): GuildPurgeDeps {
	return {
		deleteStorageObject: vi.fn(async () => {}),
		deleteSocialSubscriptions: vi.fn(async () => true),
		...overrides
	};
}

describe('purgeGuildData', () => {
	it('스토리지 파일, 소셜 구독, 서버 관련 테이블을 모두 지워요', async () => {
		const db = makeDb();
		const deps = makeDeps();
		const result = await purgeGuildData(db as unknown as RetentionDb, GUILD, deps);

		expect(deps.deleteStorageObject).toHaveBeenCalledWith('guild-assets', `${GUILD}/a.png`);
		expect(deps.deleteStorageObject).toHaveBeenCalledWith('ticket-transcripts', `${GUILD}/t.json.gz`);
		expect(deps.deleteSocialSubscriptions).toHaveBeenCalledWith(GUILD);
		expect(db.guild.deleteMany).toHaveBeenCalledWith({ where: { id: GUILD } });
		for (const table of ['channelChatHistory', 'ttsUserSetting', 'ttsPronunciation', 'scheduledJob', 'socialSubscription'] as const) {
			expect(db[table].deleteMany).toHaveBeenCalledWith({ where: { guildId: GUILD } });
		}
		expect(db.$transaction).toHaveBeenCalledTimes(1);
		expect(result).toEqual({ storageObjects: 2, socialViaNotifier: true });
	});

	it('스토리지 파일이 많아도 동시에 5개까지만 지워요', async () => {
		const db = makeDb();
		db.guildAsset.findMany.mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ bucket: 'guild-assets', key: `${GUILD}/${i}.png` })));
		let active = 0;
		let peak = 0;
		const deps = makeDeps({
			deleteStorageObject: vi.fn(async () => {
				active++;
				peak = Math.max(peak, active);
				await new Promise((resolve) => setTimeout(resolve, 1));
				active--;
			})
		});

		const result = await purgeGuildData(db as unknown as RetentionDb, GUILD, deps);

		expect(deps.deleteStorageObject).toHaveBeenCalledTimes(13);
		expect(peak).toBeLessThanOrEqual(5);
		expect(result.storageObjects).toBe(13);
	});

	it('스토리지 삭제가 실패하면 DB를 건드리지 않아 다음에 다시 시도할 수 있어요', async () => {
		const db = makeDb();
		const deps = makeDeps({ deleteStorageObject: vi.fn(async () => Promise.reject(new Error('storage down'))) });
		await expect(purgeGuildData(db as unknown as RetentionDb, GUILD, deps)).rejects.toThrow('storage down');
		expect(db.$transaction).not.toHaveBeenCalled();
		expect(db.guild.deleteMany).not.toHaveBeenCalled();
	});
});

describe('runDataRetention', () => {
	it('보존 기간이 지난 서버만 정리하고 정리 시각을 남겨요', async () => {
		const db = makeDb({ lifecycle: [{ guildId: GUILD }] });
		const result = await runDataRetention(db as unknown as RetentionDb, makeDeps(), NOW);

		const cutoff = new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000);
		expect(db.guildLifecycle.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { leftAt: { lt: cutoff }, dataPurgedAt: null } }));
		expect(db.guildLifecycle.updateMany).toHaveBeenCalledWith({ where: { guildId: GUILD, leftAt: { lt: cutoff } }, data: { dataPurgedAt: NOW } });
		expect(result).toEqual({
			purgedGuilds: 1,
			failedGuilds: 0,
			chatHistoryRows: 1,
			securityIncidents: 1,
			socialEventLogs: 0,
			scheduledJobs: 0
		});
	});

	it('30일이 지난 소셜 이벤트 로그를 5,000건 단위로 나눠서 id로 지워요', async () => {
		const db = makeDb();
		const batch = (start: number, size: number) => Array.from({ length: size }, (_, i) => ({ id: `log-${start + i}` }));
		db.socialEventLog.findMany.mockResolvedValueOnce(batch(0, 5_000)).mockResolvedValueOnce(batch(5_000, 12));
		db.socialEventLog.deleteMany.mockImplementation(async (args) => ({
			count: (args as { where: { id: { in: string[] } } }).where.id.in.length
		}));

		const result = await runDataRetention(db as unknown as RetentionDb, makeDeps(), NOW);

		expect(db.socialEventLog.findMany).toHaveBeenNthCalledWith(1, {
			where: { deliveredAt: { lt: new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000) } },
			orderBy: { id: 'asc' },
			select: { id: true },
			take: 5_000
		});
		expect(db.socialEventLog.deleteMany).toHaveBeenCalledTimes(2);
		expect(db.socialEventLog.deleteMany).toHaveBeenLastCalledWith({ where: { id: { in: batch(5_000, 12).map((row) => row.id) } } });
		expect(db.socialEventLog.findMany).toHaveBeenCalledTimes(2);
		expect(result.socialEventLogs).toBe(5_012);
	});

	it('끝난 예약 작업 중 30일이 지난 것만 지워요', async () => {
		const db = makeDb();
		db.scheduledJob.findMany.mockResolvedValueOnce([{ id: 'job-1' }]);
		await runDataRetention(db as unknown as RetentionDb, makeDeps(), NOW);

		expect(db.scheduledJob.findMany).toHaveBeenCalledWith({
			where: { status: { in: ['done', 'failed'] }, updatedAt: { lt: new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000) } },
			orderBy: { id: 'asc' },
			select: { id: true },
			take: 5_000
		});
		expect(db.scheduledJob.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['job-1'] } } });
	});

	it('90일 넘게 쓰이지 않은 채널 대화 기록을 지워요', async () => {
		const db = makeDb();
		await runDataRetention(db as unknown as RetentionDb, makeDeps(), NOW);
		expect(db.channelChatHistory.deleteMany).toHaveBeenCalledWith({
			where: { updatedAt: { lt: new Date(NOW.getTime() - 90 * 24 * 60 * 60 * 1000) } }
		});
	});

	it('7일이 지난 보안 기록을 지워요', async () => {
		const db = makeDb();
		await runDataRetention(db as unknown as RetentionDb, makeDeps(), NOW);
		expect(db.securityIncident.deleteMany).toHaveBeenCalledWith({
			where: { createdAt: { lt: new Date(NOW.getTime() - 7 * 24 * 60 * 60 * 1000) } }
		});
	});

	it('지난 인증 링크를 지워요', async () => {
		const db = makeDb();
		await runDataRetention(db as unknown as RetentionDb, makeDeps(), NOW);
		expect(db.verifySession.deleteMany).toHaveBeenCalledWith({ where: { expiresAt: { lt: NOW } } });
	});

	it('실패한 서버는 표시하지 않고 다음 실행으로 넘겨요', async () => {
		const db = makeDb({ lifecycle: [{ guildId: GUILD }] });
		const deps = makeDeps({ deleteStorageObject: vi.fn(async () => Promise.reject(new Error('x'))) });
		const result = await runDataRetention(db as unknown as RetentionDb, deps, NOW);
		expect(result.failedGuilds).toBe(1);
		expect(db.guildLifecycle.updateMany).not.toHaveBeenCalled();
	});
});

describe('createGuildPurgeDeps', () => {
	it('스토리지와 notifier에 각자의 키로 삭제를 요청해요', async () => {
		const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
		const deps = createGuildPurgeDeps({
			storageUrl: 'http://storage:3003/',
			storageAuthKey: 'storage-key',
			notifierUrl: 'http://notifier:3004',
			notifierAuthKey: 'notifier-key',
			fetchFn: fetchFn as unknown as typeof fetch
		});
		await deps.deleteStorageObject('guild-assets', `${GUILD}/a.png`);
		expect(await deps.deleteSocialSubscriptions(GUILD)).toBe(true);
		expect(fetchFn).toHaveBeenNthCalledWith(
			1,
			`http://storage:3003/guild-assets/${GUILD}/a.png`,
			expect.objectContaining({ method: 'DELETE', headers: { authorization: 'storage-key' } })
		);
		expect(fetchFn).toHaveBeenNthCalledWith(
			2,
			`http://notifier:3004/v1/guilds/${GUILD}/social/subscriptions`,
			expect.objectContaining({ method: 'DELETE', headers: { authorization: 'notifier-key' } })
		);
	});

	it('스토리지 404는 이미 지워진 것으로 봐요', async () => {
		const fetchFn = vi.fn(async () => new Response(null, { status: 404 }));
		const deps = createGuildPurgeDeps({ storageUrl: 'http://s', storageAuthKey: 'k', fetchFn: fetchFn as unknown as typeof fetch });
		await expect(deps.deleteStorageObject('guild-assets', 'x.png')).resolves.toBeUndefined();
	});
});
