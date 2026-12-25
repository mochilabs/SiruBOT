import { resolveYouTubeVideoId } from '@sirubot/utils';
import type { Track } from 'lavalink-client';
import type { AppLogger } from '../../../../lib/appLogger.ts';
import { KeyedTimers } from '../../../../lib/keyedTimers.ts';
import type { Stoppable } from '../../../../lib/lifecycle.ts';
import { isLyricsNotFound, type DataApiClient, type LyricsResult } from '../../../../services/dataApiClient.ts';
import { LIVE_LEAD_MS, parseLiveLines } from '../../discord/utils/liveLyrics.ts';
import { isTtsClip } from '../requester.ts';
import type { CustomPlayer } from './customPlayer.ts';
import { buildLyricCues, cueIndexAt, lyricFrame, maxLyricRows, type LyricCue, type LyricSlot, type PanelLyricFrame } from './lyricCues.ts';
import { nowPlayingTrack } from './nowPlaying.ts';

const MAX_CONCURRENT_FETCHES = 4;
const MAX_FETCH_ATTEMPTS = 2;
const RETRY_AFTER_MS = 30_000;
/** 5초 갱신이 위치를 조금 뒤로 고쳐도 이미 보여준 줄로 되돌아가지 않아요. */
const STEP_BACK_TOLERANCE_MS = 1_000;
/** 이보다 오래 걸린 수정은 채널 제한에 걸린 것으로 봐요. */
const SLOW_EDIT_MS = 3_000;
const SLOW_EDIT_REST_MS = 30_000;
const MAX_EDIT_FAILURES = 3;

interface TrackLyrics {
	key: string;
	player: CustomPlayer;
	attempts: number;
	cues: LyricCue[];
	translation: Record<string, string> | null;
	rows: number;
	shown: number;
	/** 찾기가 끝났어요. 가사가 없어도 true예요. */
	settled: boolean;
	failedEdits: number;
}

export interface PanelLyricsDeps {
	logger: Pick<AppLogger, 'debug' | 'warn'>;
	search: DataApiClient['searchLyricsForTrack'];
	/** 가사가 도착했어요. 화면을 다시 그릴 때예요. */
	onReady(player: CustomPlayer): void;
	/** 보여줄 가사가 없는 것으로 끝났어요. */
	onMissing?(player: CustomPlayer): void;
}

function lyricTrackOf(player: CustomPlayer): Track | null {
	const track = nowPlayingTrack(player);
	return track && !track.info.isStream && !isTtsClip(track) ? track : null;
}

const trackKey = (track: Track) => `${track.info.identifier}|${track.info.uri ?? ''}`;

/** 원곡과 속도가 다르면 가사 시각이 맞지 않아요. */
const changesSpeed = (player: CustomPlayer) =>
	player.filterState?.toggles.some((toggle) => toggle === 'nightcore' || toggle === 'vaporwave') ?? false;

/** 고정 패널에 보여줄 가사를 받아서 들고 있어요. 메시지는 고칠 수 없고, 고치는 일은 PlayerNotifier만 해요. */
export class PanelLyrics implements Stoppable {
	public readonly name = '고정 패널 가사';
	private readonly tracks = new Map<string, TrackLyrics>();
	private readonly restUntil = new Map<string, number>();
	private readonly retries = new KeyedTimers('고정 패널 가사 다시 찾기');
	private readonly waiting: TrackLyrics[] = [];
	private fetching = 0;
	private stopped = false;

	public constructor(private readonly deps: PanelLyricsDeps) {}

	/** 곡이 바뀌었으면 가사를 새로 받아요. 여러 번 불러도 돼요. */
	public sync(player: CustomPlayer): void {
		const track = lyricTrackOf(player);
		// 낭독이 끝나면 같은 곡으로 돌아와서 받아 둔 가사를 남겨요.
		if (this.stopped || !track || changesSpeed(player)) return;
		const key = trackKey(track);
		const held = this.tracks.get(player.guildId);
		if (held?.key === key) {
			held.player = player;
			return;
		}
		this.retries.clear(player.guildId);
		const entry: TrackLyrics = { key, player, attempts: 0, cues: [], translation: null, rows: 0, shown: -1, settled: false, failedEdits: 0 };
		this.tracks.set(player.guildId, entry);
		this.enqueue(entry);
	}

	public frame(player: CustomPlayer): PanelLyricFrame | null {
		const entry = this.active(player);
		if (!entry) return null;
		entry.shown = this.cueNow(entry, player);
		return lyricFrame(entry.cues, entry.shown, entry.translation, entry.rows);
	}

	/** 가사가 없을 때 찾는 중인지 없는 것인지 알려줘요. */
	public slot(player: CustomPlayer): LyricSlot {
		const frame = this.frame(player);
		if (frame) return frame;
		const track = lyricTrackOf(player);
		const entry = this.tracks.get(player.guildId);
		return track && entry?.key === trackKey(track) && !entry.settled && !changesSpeed(player) ? 'searching' : 'missing';
	}

	/** 다음 묶음으로 넘길 때까지 남은 시간. 지금 묶음이 아직 화면에 없으면 0, 가사가 없거나 멈췄거나 쉬는 중이면 null. */
	public nextCueInMs(player: CustomPlayer, drawnCue: number | null): number | null {
		const entry = this.active(player);
		if (!entry || player.paused || (this.restUntil.get(player.guildId) ?? 0) > Date.now()) return null;
		const current = this.cueNow(entry, player);
		if (current !== drawnCue) return 0;
		const next = entry.cues[current + 1];
		return next ? Math.max(0, next.startMs - LIVE_LEAD_MS - player.position) : null;
	}

	public onEdited(player: CustomPlayer, elapsedMs: number): void {
		const entry = this.tracks.get(player.guildId);
		if (!entry) return;
		entry.failedEdits = 0;
		if (elapsedMs > SLOW_EDIT_MS) this.restUntil.set(player.guildId, Date.now() + SLOW_EDIT_REST_MS);
	}

	/** 권한이 없거나 연달아 실패하면 그 곡에서는 가사를 꺼요. */
	public onEditFailed(player: CustomPlayer, forbidden: boolean): void {
		const entry = this.active(player);
		if (!entry) return;
		entry.failedEdits += 1;
		if (!forbidden && entry.failedEdits < MAX_EDIT_FAILURES) return;
		entry.cues = [];
		this.deps.logger.warn(`Panel lyrics are off for this track after failed edits (guild ${player.guildId})`);
	}

	/** 재생이 끝났거나 패널을 옮겼어요. */
	public drop(guildId: string): void {
		this.tracks.delete(guildId);
		this.restUntil.delete(guildId);
		this.retries.clear(guildId);
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		this.tracks.clear();
		this.restUntil.clear();
		this.waiting.length = 0;
		await this.retries.stop();
	}

	private active(player: CustomPlayer): TrackLyrics | null {
		const entry = this.tracks.get(player.guildId);
		const track = lyricTrackOf(player);
		if (!entry || entry.cues.length === 0 || !track || entry.key !== trackKey(track) || changesSpeed(player)) return null;
		return entry;
	}

	private cueNow(entry: TrackLyrics, player: CustomPlayer): number {
		const position = player.position + LIVE_LEAD_MS;
		const index = cueIndexAt(entry.cues, position);
		const steppedBack = index === entry.shown - 1 && entry.cues[entry.shown]!.startMs - position <= STEP_BACK_TOLERANCE_MS;
		return steppedBack ? entry.shown : index;
	}

	private isCurrent(entry: TrackLyrics): boolean {
		return !this.stopped && this.tracks.get(entry.player.guildId) === entry;
	}

	private enqueue(entry: TrackLyrics): void {
		this.waiting.push(entry);
		this.pump();
	}

	private pump(): void {
		while (this.fetching < MAX_CONCURRENT_FETCHES) {
			const entry = this.waiting.shift();
			if (!entry) return;
			const track = this.isCurrent(entry) ? lyricTrackOf(entry.player) : null;
			if (!track || trackKey(track) !== entry.key) {
				this.forget(entry);
				continue;
			}
			this.fetching += 1;
			void this.fetch(entry, track).finally(() => {
				this.fetching -= 1;
				this.pump();
			});
		}
	}

	private async fetch(entry: TrackLyrics, track: Track): Promise<void> {
		const { guildId } = entry.player;
		entry.attempts += 1;
		try {
			const [result] = await this.deps.search(
				{
					title: track.info.title,
					artist: track.info.author,
					durationMs: track.info.duration,
					sourceName: track.info.sourceName ?? null,
					videoId: resolveYouTubeVideoId(track)
				},
				{ cachedTranslation: true }
			);
			if (this.isCurrent(entry)) this.accept(entry, result);
		} catch (error) {
			if (!this.isCurrent(entry)) return;
			if (isLyricsNotFound(error)) {
				this.settleMissing(entry);
				return;
			}
			this.deps.logger.debug(`Panel lyrics lookup failed (guild ${guildId}, attempt ${entry.attempts}):`, error);
			if (entry.attempts < MAX_FETCH_ATTEMPTS) this.retries.set(guildId, () => this.enqueue(entry), RETRY_AFTER_MS);
			else this.settleMissing(entry);
		}
	}

	private settleMissing(entry: TrackLyrics): void {
		entry.settled = true;
		this.deps.onMissing?.(entry.player);
	}

	private accept(entry: TrackLyrics, result: LyricsResult | undefined): void {
		// 길이가 어긋난 가사는 줄이 밀려서 보여주지 않아요.
		const lines = result?.timing === 'exact' ? parseLiveLines(result.syncedLyrics) : null;
		if (!lines) {
			this.settleMissing(entry);
			return;
		}
		entry.settled = true;
		entry.cues = buildLyricCues(lines);
		const translated = result?.translation?.status === 'ready' ? result.translation.lines : null;
		entry.translation = translated && Object.keys(translated).length > 0 ? translated : null;
		entry.rows = maxLyricRows(entry.cues, entry.translation);
		this.deps.onReady(entry.player);
	}

	/** 다른 곡이나 낭독으로 넘어간 사이에 버린 요청은, 곡이 돌아오면 sync가 다시 받아요. */
	private forget(entry: TrackLyrics): void {
		if (this.tracks.get(entry.player.guildId) === entry) this.tracks.delete(entry.player.guildId);
	}
}
