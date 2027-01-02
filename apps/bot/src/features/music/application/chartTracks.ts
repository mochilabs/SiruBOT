import { setTimeout as sleep } from 'node:timers/promises';
import { chartSearchQuery, chartSongKey, pickChartTrack, type ChartSong } from '@sirubot/utils/chartMatch';
import type { PrismaClient } from '@sirubot/prisma';
import type { Track, UnresolvedTrack } from 'lavalink-client';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { isPendingTrack, pendingUserData } from '../lavalink/queue/pendingTrack.ts';
import { getTargetNextTrack } from '../lavalink/queue/queueWrapper.ts';
import type { SearchNode } from './playlistPlayback.ts';

const DAY_MS = 24 * 60 * 60_000;
/** 지워진 영상이 계속 남지 않게 찾은 곡도 다시 찾아요. */
const FOUND_MS = 30 * DAY_MS;
const MISSING_MS = DAY_MS;
/** 보통은 곡이 바뀔 때 한 번만 검색해요. 빠르게 넘기거나 여러 서버가 겹칠 때만 이 제한에 걸려요. 몰아서 검색하면 유튜브가 노드 IP의 응답을 끊어요. */
const SEARCH_BURST = 5;
const SEARCH_GAP_MS = 2_000;
/** 검색이 이만큼 이어서 실패하면 막힌 것으로 보고 한동안 검색하지 않아요. */
const FAILURES_TO_PAUSE = 3;
const PAUSE_MS = 10 * 60_000;

export interface BulkDecodeNode {
	decode: { multipleTracks(encoded: string[], requester: unknown): Promise<Track[]> };
}

export interface ChartTracksDeps {
	db: Pick<PrismaClient, 'chartTrack'>;
	logger: { warn(message: string): void };
	now?: () => number;
	wait?: (ms: number) => Promise<unknown>;
}

/** 차트 곡은 누가 틀 때 처음 한 번만 유튜브에서 찾고, 찾은 곡을 모든 서버가 같이 써요. */
export class ChartTracks {
	private readonly now: () => number;
	private readonly wait: (ms: number) => Promise<unknown>;
	private readonly searching = new Map<string, Promise<string | null>>();
	/** 다음 검색을 해도 되는 시각이에요. 쉬는 동안 `SEARCH_BURST`번까지 몫이 쌓여요. */
	private nextSearchAt = -Infinity;
	private failures = 0;
	private pausedUntil = -Infinity;

	public constructor(private readonly deps: ChartTracksDeps) {
		this.now = deps.now ?? Date.now;
		this.wait = deps.wait ?? sleep;
	}

	/** 대기열에 제목만 넣어 두는 곡이에요. */
	public createPending({ title, artist, artworkUrl }: ChartSong, requester: Track['requester']): UnresolvedTrack {
		return this.attach({
			info: { title, author: artist, ...(artworkUrl ? { artworkUrl } : {}) },
			pluginInfo: {},
			requester,
			userData: pendingUserData()
		});
	}

	/** 누가 이미 튼 곡은 저장해 둔 길이와 그림까지 채우고, 영상이 없다고 확인된 곡은 빼요. 유튜브는 검색하지 않아요. */
	public async createTracks(
		entries: readonly ChartSong[],
		requester: Track['requester'],
		node: BulkDecodeNode
	): Promise<(Track | UnresolvedTrack)[]> {
		const saved = await this.loadAll(entries);
		const encoded = [...new Set([...saved.values()].filter((value) => value !== null))];
		const decoded = encoded.length > 0 ? await node.decode.multipleTracks(encoded, requester).catch(() => []) : [];
		const byEncoded = new Map(decoded.map((track) => [track.encoded, track]));
		return entries.flatMap((entry) => {
			const found = saved.get(chartSongKey(entry));
			if (found === null) return [];
			return [(found && byEncoded.get(found)) || this.createPending(entry, requester)];
		});
	}

	/** 아직 안 찾았거나 다시 찾을 때가 된 곡이에요. */
	public async missingFrom<T extends ChartSong>(entries: readonly T[]): Promise<T[]> {
		const saved = await this.loadAll(entries);
		return entries.filter((entry) => !saved.has(chartSongKey(entry)));
	}

	/** 틀지 않고 찾아서 저장만 해요. */
	public async warm(entry: ChartSong, node: SearchNode): Promise<void> {
		await this.searchOnce(chartSongKey(entry), entry, node);
	}

	/** lavalink-client는 `resolve`가 있어야 대기열에 받아 줘요. 저장했다 불러온 곡에는 없어서 다시 붙여요. */
	public attach(track: Omit<UnresolvedTrack, 'resolve'>): UnresolvedTrack {
		const pending = track as UnresolvedTrack;
		pending.resolve = async (player) => {
			if (!(await this.fill(pending, player.node))) throw new Error(`맞는 유튜브 곡이 없어요: ${pending.info.title}`);
		};
		return pending;
	}

	/**
	 * 다음 곡의 영상을 찾아 그 자리에서 채워요. 맞는 영상이 없는 곡은 빼고 그다음 곡을 찾아요.
	 * 검색이 막혔으면 그대로 두고, 당장 틀어야 하는 `now`일 때만 빼요.
	 */
	public async prepareNext(
		player: CustomPlayer,
		{ now = false, next = () => getTargetNextTrack(player) }: { now?: boolean; next?: () => Track | UnresolvedTrack | null | undefined } = {}
	): Promise<void> {
		for (let track = next(); isPendingTrack(track); track = next()) {
			try {
				if (await this.fill(track, player.node)) return;
			} catch (error) {
				this.deps.logger.warn(`[chart] ${track.info.title} 영상을 찾지 못했어요 (guild ${player.guildId}): ${String(error)}`);
				if (!now) return;
			}
			const index = player.queue.tracks.indexOf(track);
			if (index < 0) return;
			player.queue.tracks.splice(index, 1);
		}
	}

	private async fill(track: UnresolvedTrack, node: SearchNode): Promise<boolean> {
		const found = await this.find({ title: track.info.title, artist: track.info.author ?? '' }, node, track.requester);
		// 아밍과 건너뛰기가 겹치면 먼저 끝난 쪽이 이미 채웠어요.
		if (!isPendingTrack(track)) return true;
		if (!found) return false;
		const { pending: _pending, ...userData } = track.userData ?? {};
		delete (track as Partial<UnresolvedTrack>).resolve;
		Object.assign(track, found, { requester: track.requester, userData: { ...found.userData, ...userData } });
		return true;
	}

	public async find(entry: ChartSong, node: SearchNode, requester: unknown): Promise<Track | undefined> {
		const key = chartSongKey(entry);
		const saved = await this.load(key);
		if (saved && saved.encoded === null) return undefined;
		// 노드의 플러그인 버전이 바뀌면 저장한 곡을 못 풀 수 있어서, 그때는 다시 찾아요.
		const decoded = saved?.encoded ? await node.decode.singleTrack(saved.encoded, requester).catch(() => null) : null;
		if (decoded) return decoded;

		const encoded = await this.searchOnce(key, entry, node);
		return encoded === null ? undefined : ((await node.decode.singleTrack(encoded, requester)) ?? undefined);
	}

	private searchOnce(key: string, entry: ChartSong, node: SearchNode): Promise<string | null> {
		const pending = this.searching.get(key) ?? this.search(key, entry, node).finally(() => this.searching.delete(key));
		this.searching.set(key, pending);
		return pending;
	}

	/** 저장한 곡의 데이터예요. 값이 null이면 영상이 없다고 확인된 곡이에요. */
	private async loadAll(entries: readonly ChartSong[]): Promise<Map<string, string | null>> {
		const rows = await this.deps.db.chartTrack.findMany({ where: { key: { in: entries.map(chartSongKey) } } }).catch((error: unknown) => {
			this.deps.logger.warn(`[chart] 저장한 곡을 불러오지 못했어요: ${String(error)}`);
			return [];
		});
		return new Map(rows.filter((row) => this.isFresh(row)).map((row) => [row.key, row.encoded]));
	}

	private isFresh(row: { encoded: string | null; searchedAt: Date }): boolean {
		return row.searchedAt.getTime() + (row.encoded ? FOUND_MS : MISSING_MS) > this.now();
	}

	private async load(key: string): Promise<{ encoded: string | null } | null> {
		const row = await this.deps.db.chartTrack.findUnique({ where: { key } }).catch((error: unknown) => {
			this.deps.logger.warn(`[chart] 저장한 곡을 불러오지 못했어요: ${String(error)}`);
			return null;
		});
		return row && this.isFresh(row) ? row : null;
	}

	private async search(key: string, entry: ChartSong, node: SearchNode): Promise<string | null> {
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
