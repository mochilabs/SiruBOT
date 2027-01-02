import { setTimeout as sleep } from 'node:timers/promises';
import { chartSearchQuery, chartSongKey, pickChartTrack } from '@sirubot/utils/chartMatch';
import type { MusicChartEntry } from '@sirubot/utils/charts';
import type { PrismaClient } from '@sirubot/prisma';
import type { Track } from 'lavalink-client';
import type { SearchNode } from './playlistPlayback.ts';

const DAY_MS = 24 * 60 * 60_000;
/** 지워진 영상이 계속 남지 않게 찾은 곡도 다시 찾아요. */
const FOUND_MS = 30 * DAY_MS;
const MISSING_MS = DAY_MS;
/** 첫 다섯 곡은 바로 찾아 재생을 시작하고, 그 뒤로는 천천히 찾아요. 몰아서 검색하면 유튜브가 노드 IP의 응답을 끊어요. */
const SEARCH_BURST = 5;
const SEARCH_GAP_MS = 2_000;
/** 검색이 이만큼 이어서 실패하면 막힌 것으로 보고 한동안 검색하지 않아요. */
const FAILURES_TO_PAUSE = 3;
const PAUSE_MS = 10 * 60_000;

export interface ChartTrackDeps {
	db: Pick<PrismaClient, 'chartTrack'>;
	logger: { warn(message: string): void };
	now?: () => number;
	wait?: (ms: number) => Promise<unknown>;
}

/** 차트 곡은 누가 틀 때 처음 한 번만 유튜브에서 찾고, 찾은 곡을 모든 서버가 같이 써요. */
export class ChartTrackResolver {
	private readonly now: () => number;
	private readonly wait: (ms: number) => Promise<unknown>;
	private readonly searching = new Map<string, Promise<string | null>>();
	/** 다음 검색을 해도 되는 시각이에요. 쉬는 동안 `SEARCH_BURST`번까지 몫이 쌓여요. */
	private nextSearchAt = -Infinity;
	private failures = 0;
	private pausedUntil = -Infinity;

	public constructor(private readonly deps: ChartTrackDeps) {
		this.now = deps.now ?? Date.now;
		this.wait = deps.wait ?? sleep;
	}

	public toSavedTrack(entry: MusicChartEntry) {
		return {
			track: { title: entry.title, url: chartSearchQuery(entry), source: 'youtube' },
			resolve: (node: SearchNode, requester: unknown) => this.resolve(entry, node, requester)
		};
	}

	private async resolve(entry: MusicChartEntry, node: SearchNode, requester: unknown): Promise<Track | undefined> {
		const key = chartSongKey(entry);
		const saved = await this.load(key);
		if (saved && saved.encoded === null) return undefined;
		// 노드의 플러그인 버전이 바뀌면 저장한 곡을 못 풀 수 있어서, 그때는 다시 찾아요.
		const decoded = saved?.encoded ? await node.decode.singleTrack(saved.encoded, requester).catch(() => null) : null;
		if (decoded) return decoded;

		const pending = this.searching.get(key) ?? this.search(key, entry, node).finally(() => this.searching.delete(key));
		this.searching.set(key, pending);
		const encoded = await pending;
		return encoded === null ? undefined : ((await node.decode.singleTrack(encoded, requester)) ?? undefined);
	}

	private async load(key: string): Promise<{ encoded: string | null } | null> {
		const row = await this.deps.db.chartTrack.findUnique({ where: { key } }).catch((error: unknown) => {
			this.deps.logger.warn(`[chart] 저장한 곡을 불러오지 못했어요: ${String(error)}`);
			return null;
		});
		const keepMs = row?.encoded ? FOUND_MS : MISSING_MS;
		return row && row.searchedAt.getTime() + keepMs > this.now() ? row : null;
	}

	private async search(key: string, entry: MusicChartEntry, node: SearchNode): Promise<string | null> {
		const tracks = await this.searchYoutube(chartSearchQuery(entry), node);
		const encoded = pickChartTrack(entry, tracks)?.encoded ?? null;
		const data = { title: entry.title, artist: entry.artist, encoded, searchedAt: new Date(this.now()) };
		await this.deps.db.chartTrack
			.upsert({ where: { key }, create: { key, ...data }, update: data })
			.catch((error: unknown) => this.deps.logger.warn(`[chart] 찾은 곡을 저장하지 못했어요: ${String(error)}`));
		return encoded;
	}

	/** 실패하면 던져서, 유튜브가 답하지 않은 곡이 "없는 곡"으로 저장되지 않게 해요. */
	private async searchYoutube(query: string, node: SearchNode): Promise<Track[]> {
		await this.takeTurn();
		if (this.pausedUntil > this.now()) throw new Error('유튜브 검색을 쉬는 중이에요.');
		try {
			const { loadType, tracks } = await node.search({ query, source: 'ytsearch' }, undefined);
			if (loadType === 'error') throw new Error('Lavalink가 유튜브 검색에 실패했어요.');
			this.failures = 0;
			return tracks;
		} catch (error) {
			if (++this.failures >= FAILURES_TO_PAUSE) {
				this.failures = 0;
				this.pausedUntil = this.now() + PAUSE_MS;
				this.deps.logger.warn(`[chart] 유튜브 검색이 이어서 실패해 10분 동안 쉬어요: ${String(error)}`);
			}
			throw error;
		}
	}

	private async takeTurn(): Promise<void> {
		if (this.pausedUntil > this.now()) return;
		const now = this.now();
		const turn = Math.max(this.nextSearchAt, now - (SEARCH_BURST - 1) * SEARCH_GAP_MS);
		this.nextSearchAt = turn + SEARCH_GAP_MS;
		if (turn > now) await this.wait(turn - now);
	}
}
