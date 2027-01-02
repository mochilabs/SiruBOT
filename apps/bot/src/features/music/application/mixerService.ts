import type { Player, Track } from 'lavalink-client';
import { randomUUID } from 'node:crypto';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { commitLocal, sendOverride } from '../lavalink/handlers/mixerHandlers.ts';
import { isPendingTrack } from '../lavalink/queue/pendingTrack.ts';
import {
	cancelPendingInvalidate,
	getTargetNextTrack,
	getTrackUid,
	notifyQueueMutated,
	type QueueMutationOptions
} from '../lavalink/queue/queueWrapper.ts';
import { getUserQueuedTracks, removeStaleRelatedTracks } from '../lavalink/autoPlayRelated.ts';
import type { LavalinkDeps } from '../lavalink/deps.ts';
import { normalizeTrackEncoded } from '../lavalink/trackEncoded.ts';
import { AppError } from '../../../lib/appError.ts';
import { thrownName } from '../../../lib/thrownError.ts';
import { QUEUE_CHANGED_MESSAGE } from './queueControlService.ts';
import {
	MixerRequestError,
	retryOnMixerConflict,
	type ArmRequestOptions,
	type MixerAnnounceReceipt,
	type MixerStateResponse,
	type OverrideRequestOptions
} from '../lavalink/mixerProtocol.ts';
import { SPATIAL_LEVELS, type SpatialAudioState } from '@sirubot/utils/audioFilters';
import type { MixerSettings } from '../../../services/guildSettings/types.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { PlayerNotifier } from '../lavalink/player/playerNotifier.ts';

const MIXER_FILTER_KEY = 'mixer';
const MIN_CROSSFADE_MS = 500;
const MAX_CROSSFADE_MS = 15000;

interface MixerSettingsPatch {
	crossfade?: { enabled?: boolean; durationMs?: number; mode?: 'simple' | 'automix' };
	normalization?: { enabled?: boolean };
	silenceSkip?: { enabled?: boolean };
	spatial?: { enabled: boolean; intensity: number; hrtf: string };
}

function clampCrossfadeMs(ms: number): number {
	return Math.min(MAX_CROSSFADE_MS, Math.max(MIN_CROSSFADE_MS, ms));
}

function spatialPatch({ enabled, sound, level }: SpatialAudioState): NonNullable<MixerSettingsPatch['spatial']> {
	return { enabled, intensity: SPATIAL_LEVELS.find(({ id }) => id === level)!.intensity, hrtf: sound };
}

function crossfadePatch(
	settings: Pick<MixerSettings, 'crossfadeEnabled' | 'automixEnabled' | 'crossfadeMs'>
): NonNullable<MixerSettingsPatch['crossfade']> {
	return {
		enabled: settings.crossfadeEnabled || settings.automixEnabled,
		durationMs: clampCrossfadeMs(settings.crossfadeMs),
		mode: settings.automixEnabled ? 'automix' : 'simple'
	};
}

/** Fields the mixer plugin may put on an error response; any of them can be missing. */
interface MixerErrorBody {
	message?: unknown;
	lastKnownEpoch?: unknown;
	v2WindowOpenAt?: unknown;
}

function numberOrUndefined(value: unknown): number | undefined {
	return typeof value === 'number' ? value : undefined;
}

// Crossfades are clamped to 15 s; anything older belongs to an earlier transition.
const MAX_OVERLAP_ELAPSED_MS = 20_000;

export interface MixerServiceDeps {
	logger: AppLogger;
	getMixerSettings: (guildId: string) => Promise<MixerSettings>;
	callTimeoutMs: number;
	getPlayerNotifier: () => PlayerNotifier;
	lavalink: LavalinkDeps;
}

export class MixerService {
	private readonly analysisTargets = new WeakMap<Player, { encoded: string; node: object }>();
	private readonly transitionCapabilities = new WeakMap<
		object,
		{
			until: number;
			promise: Promise<{ incomingStartPositionSupported?: boolean; outgoingEndPositionSupported?: boolean }>;
		}
	>();
	private readonly filterReady = new Set<string>();
	private readonly activeOverlaps = new Map<string, string | null>();
	private readonly overlapStarts = new Map<string, { identifier: string | null; at: number }>();
	private readonly chains = new Map<string, Promise<unknown>>();
	private readonly pendingInvalidate = new Map<string, { epoch: number; resolve: () => void; reject: (e: Error) => void }>();
	public constructor(private readonly deps: MixerServiceDeps) {}

	private nodeRest(player: Player): { base: string; auth: string } {
		const o = (player.node?.options ?? {}) as { host?: string; port?: number; authorization?: string; secure?: boolean };
		const proto = o.secure ? 'https' : 'http';
		return { base: `${proto}://${o.host}:${o.port}`, auth: o.authorization ?? '' };
	}

	private async rawCall(
		player: Player,
		path: string,
		init?: { method?: string; body?: string; headers?: Record<string, string>; signal?: AbortSignal }
	): Promise<unknown> {
		const { base, auth } = this.nodeRest(player);
		let res: Response;
		try {
			res = await fetch(`${base}${path}`, {
				method: init?.method ?? 'GET',
				body: init?.body,
				headers: {
					Authorization: auth,
					'Content-Type': 'application/json',
					...(init?.headers ?? {})
				},
				signal: init?.signal ?? AbortSignal.timeout(this.deps.callTimeoutMs)
			});
		} catch (error) {
			if (thrownName(error) === 'AbortError') {
				throw new MixerRequestError(504, `mixer ${path} -> request aborted / timeout`);
			}
			throw new MixerRequestError(504, `mixer ${path} -> unreachable: ${error instanceof Error ? error.message : String(error)}`);
		}

		if (res.status === 204) return null;
		let text: string;
		try {
			text = await res.text();
		} catch (error) {
			throw new MixerRequestError(502, `mixer ${path} -> body read failed: ${error instanceof Error ? error.message : String(error)}`);
		}

		let body: unknown = null;
		try {
			body = text ? JSON.parse(text) : null;
		} catch {
			body = { message: text };
		}

		if (!res.ok) {
			const errorBody = (typeof body === 'object' && body !== null ? body : {}) as MixerErrorBody;
			throw new MixerRequestError(res.status, `mixer ${path} -> ${res.status}: ${errorBody.message ?? text}`, {
				lastKnownEpoch: numberOrUndefined(errorBody.lastKnownEpoch),
				v2WindowOpenAt: numberOrUndefined(errorBody.v2WindowOpenAt)
			});
		}
		return body;
	}

	public enqueue<T>(guildId: string, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
		const prev = this.chains.get(guildId) ?? Promise.resolve();
		const next = prev.catch(() => {}).then(() => this.attempt(fn));
		this.chains.set(guildId, next);
		void next.then(
			() => {
				if (this.chains.get(guildId) === next) this.chains.delete(guildId);
			},
			() => {
				if (this.chains.get(guildId) === next) this.chains.delete(guildId);
			}
		);
		return next;
	}

	private async attempt<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
		for (let i = 0; i < 2; i++) {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), 2000);
			try {
				return await fn(controller.signal);
			} catch (err) {
				if (i === 1) throw err;
				// Do not retry 4xx errors (client faults / protocol fencing)
				if (err instanceof MixerRequestError && err.status >= 400 && err.status < 500) {
					throw err;
				}
			} finally {
				clearTimeout(timer);
			}
		}
		throw new Error('unreachable');
	}

	public async arm(player: CustomPlayer, opts: ArmRequestOptions, idemKey: string = randomUUID()): Promise<unknown> {
		const gid = String(player.guildId);
		return this.enqueue(gid, (signal) =>
			this.rawCall(player, '/mixer/queue/arm', {
				method: 'POST',
				body: JSON.stringify({
					guildId: gid,
					epoch: opts.epoch,
					encodedTrack: opts.encodedTrack,
					isEmpty: !!opts.isEmpty,
					...(opts.preserveTransition === undefined ? {} : { preserveTransition: opts.preserveTransition }),
					...(opts.startPositionMs === undefined ? {} : { startPositionMs: opts.startPositionMs }),
					...(opts.outgoingEndPositionMs === undefined ? {} : { outgoingEndPositionMs: opts.outgoingEndPositionMs })
				}),
				headers: { 'Idempotency-Key': idemKey },
				signal
			})
		);
	}

	public async invalidate(player: CustomPlayer, epoch: number): Promise<void> {
		const gid = String(player.guildId);
		this.activeOverlaps.delete(gid);
		const { promise, resolve, reject } = Promise.withResolvers<void>();
		const old = this.pendingInvalidate.get(gid);
		if (old) {
			old.resolve();
		}
		this.pendingInvalidate.set(gid, { epoch, resolve, reject });

		void this.enqueue(gid, async (signal) => {
			const item = this.pendingInvalidate.get(gid);
			if (!item) return;
			// Pop before the network call so an in-flight request is never mistaken for a queued item.
			this.pendingInvalidate.delete(gid);
			const sendInvalidate = (targetEpoch: number, sig: AbortSignal) =>
				this.rawCall(player, '/mixer/queue/invalidate', {
					method: 'POST',
					body: JSON.stringify({ guildId: gid, epoch: targetEpoch }),
					headers: { 'Idempotency-Key': randomUUID() },
					signal: sig
				});
			try {
				await retryOnMixerConflict(player, (isRetry) =>
					sendInvalidate(
						isRetry ? Math.max(item.epoch, player.currentEpoch ?? item.epoch) : item.epoch,
						isRetry ? AbortSignal.timeout(this.deps.callTimeoutMs) : signal
					)
				);
				item.resolve();
			} catch (err: unknown) {
				item.reject(err instanceof Error ? err : new Error(String(err)));
			}
		}).catch((err) => {
			this.deps.logger.debug(`[mixer] invalidate queue task error (guild ${gid}): ${err}`);
		});
		return promise;
	}

	public async override(player: CustomPlayer, opts: OverrideRequestOptions, idemKey: string = randomUUID()): Promise<unknown> {
		const gid = String(player.guildId);
		this.activeOverlaps.delete(gid);
		return this.enqueue(gid, (signal) =>
			this.rawCall(player, '/mixer/queue/override', {
				method: 'POST',
				body: JSON.stringify({
					guildId: gid,
					epoch: opts.epoch,
					action: opts.action,
					encodedTrack: opts.encodedTrack ?? undefined
				}),
				headers: { 'Idempotency-Key': idemKey },
				signal
			})
		);
	}

	public async skip(player: CustomPlayer, position?: number, uid?: string): Promise<void> {
		if (typeof position === 'number' && position >= 1) {
			// position is 1-based over getUserQueuedTracks(); drop raw tracks up to that user track.
			const userTracks = getUserQueuedTracks(player);
			const target = uid === undefined ? userTracks[position - 1] : userTracks.find((track) => getTrackUid(track) === uid);
			if (!target) {
				if (uid !== undefined) throw new AppError('conflict', QUEUE_CHANGED_MESSAGE, { ephemeral: true });
				throw new AppError('not_found', '그 곡은 이제 대기열에 없어요. 목록을 확인하고 다시 시도해 주세요.', { ephemeral: true });
			}
			await removeStaleRelatedTracks(this.deps.lavalink, player);
			const rawIndex = player.queue.tracks.indexOf(target);
			if (rawIndex < 0) throw new AppError('conflict', QUEUE_CHANGED_MESSAGE, { ephemeral: true });
			if (rawIndex > 0) player.queue.tracks.splice(0, rawIndex);
		}

		if (isPendingTrack(player.queue.tracks[0])) {
			await this.deps.lavalink.chartTracks?.prepareNext(player, { now: true, next: () => player.queue.tracks[0] });
		}

		const explicitJump = typeof position === 'number' && position >= 1;
		const next = explicitJump
			? (player.queue.tracks[0] as Track | undefined)
			: ((player.queue.tracks[0] as Track | undefined) ?? getTargetNextTrack(player) ?? undefined);
		if (!next) {
			player.queue.current = null;
			notifyQueueMutated(this.deps.lavalink, player, { invalidate: false, bumpEpoch: true, force: true });
			cancelPendingInvalidate(player);
			void player.queue?.utils?.save?.()?.catch(() => null);
			this.deps.getPlayerNotifier().updateController(player);
			await sendOverride(this.deps.lavalink, player, 'STOP', null);
			return;
		}

		commitLocal(this.deps.lavalink, player, next, { invalidate: false, bumpEpoch: true, force: true });
		cancelPendingInvalidate(player);
		await sendOverride(this.deps.lavalink, player, 'PLAY_NOW', next.encoded ?? null);
	}
	public async reset(player: CustomPlayer, epoch: number, idemKey: string = randomUUID()): Promise<unknown> {
		const gid = String(player.guildId);
		this.activeOverlaps.delete(gid);
		return this.enqueue(gid, (signal) =>
			this.rawCall(player, '/mixer/reset', {
				method: 'POST',
				body: JSON.stringify({ guildId: gid, epoch }),
				headers: { 'Idempotency-Key': idemKey },
				signal
			})
		);
	}

	public async getState(player: Player, signal?: AbortSignal): Promise<MixerStateResponse> {
		const gid = encodeURIComponent(String(player.guildId));
		return (await this.rawCall(player, `/mixer/state?guildId=${gid}`, { signal })) as MixerStateResponse;
	}

	public async prepareNextAnalysis(player: CustomPlayer, track: Track | null): Promise<void> {
		if (!track?.encoded || track.info.isStream || !track.info.isSeekable) {
			this.analysisTargets.delete(player);
			return;
		}
		const previous = this.analysisTargets.get(player);
		const encodedTrack = normalizeTrackEncoded(track.encoded);
		if (previous?.encoded === encodedTrack && previous.node === player.node) return;
		const target = { encoded: encodedTrack, node: player.node };
		this.analysisTargets.set(player, target);
		try {
			const settings = await this.deps.getMixerSettings(player.guildId);
			if (!settings.automixEnabled) {
				if (this.analysisTargets.get(player) === target) this.analysisTargets.delete(player);
				return;
			}
			if (this.analysisTargets.get(player) !== target || player.node !== target.node) return;
			const state = await this.getState(player, AbortSignal.timeout(750));
			if (this.analysisTargets.get(player) !== target || player.node !== target.node) return;
			if (state.adaptiveTransitionsSupported !== true) {
				this.analysisTargets.delete(player);
				return;
			}
			const receipt: unknown = await this.rawCall(player, '/mixer/analyze', {
				method: 'POST',
				body: JSON.stringify({ guildId: String(player.guildId), encodedTrack }),
				signal: AbortSignal.timeout(750)
			});
			if (
				(!receipt || typeof receipt !== 'object' || !('accepted' in receipt) || receipt.accepted !== true) &&
				this.analysisTargets.get(player) === target
			) {
				this.analysisTargets.delete(player);
			}
		} catch {
			if (this.analysisTargets.get(player) === target) this.analysisTargets.delete(player);
		}
	}

	public async getInfo(
		player: Player
	): Promise<{ protocolVersion: number; version: string; incomingStartPositionSupported?: boolean; outgoingEndPositionSupported?: boolean }> {
		return (await this.rawCall(player, '/mixer/info')) as {
			protocolVersion: number;
			version: string;
			incomingStartPositionSupported?: boolean;
			outgoingEndPositionSupported?: boolean;
		};
	}

	private async capabilities(player: Player): Promise<{ incomingStartPositionSupported?: boolean; outgoingEndPositionSupported?: boolean }> {
		const node = player.node;
		if (!node) return {};
		const cached = this.transitionCapabilities.get(node);
		if (cached && cached.until > Date.now()) return cached.promise;
		const promise = this.getInfo(player).catch((error: unknown) => {
			this.transitionCapabilities.delete(node);
			throw error;
		});
		this.transitionCapabilities.set(node, { until: Date.now() + 60_000, promise });
		return promise;
	}

	public async supportsIncomingStart(player: Player): Promise<boolean> {
		return (await this.capabilities(player)).incomingStartPositionSupported === true;
	}

	public async supportsOutgoingEnd(player: Player): Promise<boolean> {
		return (await this.capabilities(player)).outgoingEndPositionSupported === true;
	}
	public async clearNext(player: Player, opts?: QueueMutationOptions): Promise<void> {
		notifyQueueMutated(this.deps.lavalink, player as CustomPlayer, opts);
	}
	public async preloadUpcoming(player: Player, opts?: QueueMutationOptions): Promise<void> {
		notifyQueueMutated(this.deps.lavalink, player as CustomPlayer, opts);
	}

	public async primeForPlay(player: Player): Promise<void> {
		await this.ensureMixerFilter(player).catch(() => null);
	}

	public isOverlapActive(guildId: string): boolean {
		return this.activeOverlaps.has(String(guildId));
	}

	/** How long the incoming track has already played, when its crossfade overlap began recently. */
	public overlapElapsedMs(guildId: string, identifier: string | undefined): number {
		const start = this.overlapStarts.get(String(guildId));
		if (!start || !identifier || start.identifier !== identifier) return 0;
		const elapsed = Date.now() - start.at;
		return elapsed >= 0 && elapsed <= MAX_OVERLAP_ELAPSED_MS ? elapsed : 0;
	}

	public getOverlapTrackIdentifier(guildId: string): string | null {
		return this.activeOverlaps.get(String(guildId)) ?? null;
	}

	public markUnmanaged(guildId: string): void {
		const gid = String(guildId);
		this.activeOverlaps.delete(gid);
		this.overlapStarts.delete(gid);
		this.pendingInvalidate.delete(gid);
	}

	public observeMixerEvent(payload: unknown): void {
		const msg = payload as { op?: string; type?: string; guildId?: string; track?: { identifier?: string } } | null;
		if (!msg || msg.op !== 'mixer' || !msg.guildId) return;
		const gid = String(msg.guildId);
		if (msg.type === 'overlapStart') {
			this.activeOverlaps.set(gid, msg.track?.identifier ?? null);
			this.overlapStarts.set(gid, { identifier: msg.track?.identifier ?? null, at: Date.now() });
		} else if (msg.type === 'overlapEnd' || msg.type === 'MixerAdvancedEvent' || msg.type === 'MixerOverriddenEvent') {
			this.activeOverlaps.delete(gid);
		}
	}

	private patchSettings(player: Player, body: MixerSettingsPatch): Promise<unknown> {
		return this.rawCall(player, `/mixer/${encodeURIComponent(String(player.guildId))}`, { method: 'PATCH', body: JSON.stringify(body) });
	}

	private notifyIfPlaying(player: Player): void {
		if ((player as CustomPlayer).mixerRuntime && (player.playing || player.paused || player.queue?.current)) {
			notifyQueueMutated(this.deps.lavalink, player as CustomPlayer, { force: true });
		}
	}

	public async setCrossfade(player: Player, enabled: boolean, durationMs?: number): Promise<MixerStateResponse> {
		const settings = await this.deps.getMixerSettings(player.guildId);
		const crossfade = { ...crossfadePatch(settings), enabled, ...(durationMs === undefined ? {} : { durationMs: clampCrossfadeMs(durationMs) }) };
		const res = (await this.patchSettings(player, { crossfade })) as MixerStateResponse;
		this.notifyIfPlaying(player);
		return res;
	}

	public async setAutomix(player: Player, settings: MixerSettings): Promise<void> {
		await this.patchSettings(player, { crossfade: crossfadePatch(settings) });
		this.notifyIfPlaying(player);
	}

	public async setNormalization(player: Player, enabled: boolean): Promise<MixerStateResponse> {
		return (await this.patchSettings(player, { normalization: { enabled } })) as MixerStateResponse;
	}

	public async setSilence(player: Player, enabled: boolean): Promise<MixerStateResponse> {
		return (await this.patchSettings(player, { silenceSkip: { enabled } })) as MixerStateResponse;
	}

	public async supportsSpatial(player: Player): Promise<boolean> {
		return typeof (await this.getState(player)).spatialEnabled === 'boolean';
	}

	public async setSpatial(player: Player, spatial: SpatialAudioState): Promise<void> {
		await this.ensureMixerFilter(player);
		await this.patchSpatial(player, spatial);
	}

	private async patchSpatial(player: Player, spatial: SpatialAudioState): Promise<void> {
		const state = (await this.patchSettings(player, { spatial: spatialPatch(spatial) })) as MixerStateResponse | null;
		if (state?.spatialEnabled !== spatial.enabled) throw new MixerRequestError(501, 'mixer spatial audio is not supported by this node');
	}

	// Sent apart from the other settings: a node without spatial audio may refuse the whole request.
	private async restoreSpatial(player: Player): Promise<void> {
		const spatial = (player as CustomPlayer).filterState?.spatial;
		if (!spatial?.enabled) return;
		await this.patchSpatial(player, spatial).catch((error) => {
			this.deps.logger.warn(`[mixer] 공간 음향을 다시 적용하지 못했어요 (guild ${player.guildId}): ${error}`);
		});
	}

	public async reapplyMixerFilter(player: Player): Promise<void> {
		this.filterReady.delete(String(player.guildId));
		await this.ensureMixerFilter(player).catch((error) => {
			this.deps.logger.warn(`[mixer] mixer filter re-apply failed (guild ${player.guildId}): ${error}`);
		});
	}

	public async enableMixerFilter(player: Player): Promise<void> {
		const fm = player.filterManager;
		// lavalink-client types only the plugin filters it knows about; the mixer plugin's key is not one of them.
		fm.data.pluginFilters = {
			...((fm.data.pluginFilters ?? {}) as Record<string, unknown>),
			[MIXER_FILTER_KEY]: { guildId: String(player.guildId) }
		} as typeof fm.data.pluginFilters;
		await fm.applyPlayerFilters();
	}

	public async pushCrossfadeConfig(player: Player): Promise<void> {
		const settings = await this.deps.getMixerSettings(player.guildId);
		try {
			await this.patchSettings(player, {
				crossfade: crossfadePatch(settings),
				normalization: { enabled: settings.normalizationEnabled },
				silenceSkip: { enabled: settings.silenceSkip }
			});
		} catch (error) {
			if (!(error instanceof MixerRequestError) || (error.status !== 404 && error.status !== 405)) throw error;
			this.deps.logger.warn(
				`[mixer] 노드가 PATCH /mixer를 지원하지 않아요. mixer 플러그인을 1.0.0 이상으로 올려 주세요 (guild ${player.guildId})`
			);
			return;
		}
		await this.restoreSpatial(player);
	}

	public async ensureMixerFilter(player: Player): Promise<void> {
		const gid = String(player.guildId);
		if (this.filterReady.has(gid)) return;
		await this.enableMixerFilter(player);
		await this.pushCrossfadeConfig(player);
		this.filterReady.add(gid);
	}

	public hasMixerFilter(player: Player): boolean {
		const pluginFilters = player.filterManager?.data?.pluginFilters as Record<string, unknown> | undefined;
		return Boolean(pluginFilters?.[MIXER_FILTER_KEY]);
	}

	/** Lavalink는 재생 중 트랙의 필터 체인을 filters op만으로 재구성하지 않으므로 재전송 후 현재 위치로 seek한다. */
	public async rebuildMixerChain(player: Player): Promise<void> {
		this.markFiltersStale(player.guildId);
		await this.ensureMixerFilter(player);
		const current = player.queue?.current;
		if (!current || current.info?.isStream || !current.info?.isSeekable) return;
		await player.seek(player.position);
	}

	public resetFilterReadiness(): void {
		this.filterReady.clear();
	}

	public markFiltersStale(guildId: string): void {
		this.filterReady.delete(String(guildId));
	}

	/** 활성 안내는 유지하고 대기 중인 안내 큐만 비운다. */
	public async clearAnnounceQueue(player: Player): Promise<number> {
		const result = (await this.rawCall(player, '/mixer/announce/queue', { method: 'DELETE' })) as { cleared?: number } | null;
		return typeof result?.cleared === 'number' ? result.cleared : 0;
	}

	public async cancelAnnounce(player: Player): Promise<void> {
		await this.rawCall(player, '/mixer/announce/cancel', { method: 'POST' });
	}

	public async announce(
		player: Player,
		identifier: string,
		duckLevel: number,
		mode?: 'sequential' | 'parallel',
		channel?: 'both' | 'left' | 'right',
		gain?: number
	): Promise<MixerAnnounceReceipt> {
		return (await this.rawCall(player, '/mixer/announce', {
			method: 'POST',
			body: JSON.stringify({
				guildId: String(player.guildId),
				identifier,
				duckLevel,
				...(mode ? { mode } : {}),
				...(channel && channel !== 'both' ? { channel } : {}),
				...(gain === undefined ? {} : { gain })
			})
		})) as MixerAnnounceReceipt;
	}
}
