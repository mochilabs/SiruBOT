import type { Player, Track } from 'lavalink-client';
import { randomUUID } from 'node:crypto';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { commitLocal, sendOverride } from '../lavalink/handlers/mixerHandlers.ts';
import { cancelPendingInvalidate, getTargetNextTrack, notifyQueueMutated, type QueueMutationOptions } from '../lavalink/queue/queueWrapper.ts';
import { removeStaleRelatedTracks } from '../lavalink/autoPlayRelated.ts';
import type { LavalinkDeps } from '../lavalink/deps.ts';
import { normalizeTrackEncoded } from '../lavalink/trackEncoded.ts';
import { thrownName } from '../../../lib/thrownError.ts';
import {
	MixerRequestError,
	type ArmRequestOptions,
	type MixerAnnounceReceipt,
	type MixerStateResponse,
	type OverrideRequestOptions
} from '../lavalink/mixerProtocol.ts';
import type { MixerSettings } from '../../../services/guildSettings/types.ts';
import * as guildMixer from '../../../services/guildSettings/mixer.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { GuildService } from '../../../services/guildService.ts';
import type { PlayerNotifier } from '../lavalink/player/playerNotifier.ts';

const MIXER_FILTER_KEY = 'mixer';

/** Fields the mixer plugin may put on an error response; any of them can be missing. */
interface MixerErrorBody {
	message?: unknown;
	lastKnownEpoch?: unknown;
	v2WindowOpenAt?: unknown;
}

function numberOrUndefined(value: unknown): number | undefined {
	return typeof value === 'number' ? value : undefined;
}

class AutomixUnsupportedError extends Error {
	constructor() {
		super('이 Lavalink 서버는 AutoMix를 지원하지 않아요. 믹서 플러그인을 업데이트해 주세요.');
	}
}

// Crossfades are clamped to 15 s; anything older belongs to an earlier transition.
const MAX_OVERLAP_ELAPSED_MS = 20_000;

export interface MixerServiceDeps {
	logger: AppLogger;
	guildService: GuildService;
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
				try {
					await sendInvalidate(item.epoch, signal);
				} catch (error: unknown) {
					if (!(error instanceof MixerRequestError) || error.status !== 409) {
						throw error;
					}
					if (typeof error.lastKnownEpoch === 'number') {
						player.currentEpoch = Math.max(player.currentEpoch ?? item.epoch, error.lastKnownEpoch);
					}
					if (typeof error.v2WindowOpenAt === 'number') {
						const waitMs = error.v2WindowOpenAt - Date.now() + 50;
						if (waitMs > 0) {
							const { promise: waitPromise, resolve: waitResolve } = Promise.withResolvers<void>();
							setTimeout(waitResolve, waitMs);
							await waitPromise;
						}
					}
					const retryEpoch = Math.max(item.epoch, player.currentEpoch ?? item.epoch);
					await sendInvalidate(retryEpoch, AbortSignal.timeout(this.deps.callTimeoutMs));
				}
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

	public async skip(player: CustomPlayer, position?: number): Promise<void> {
		if (typeof position === 'number' && position > 1) {
			// position은 getUserQueuedTracks 기준이라 스플라이스 전에 선예열 추천곡을 먼저 걷어낸다.
			await removeStaleRelatedTracks(this.deps.lavalink, player);
			const dropCount = Math.min(position - 1, player.queue.tracks.length);
			player.queue.tracks.splice(0, dropCount);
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
			const settings = await guildMixer.getMixerSettings(this.deps.guildService, player.guildId);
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

	public async clearNextLenient(player: Player, opts?: QueueMutationOptions): Promise<void> {
		notifyQueueMutated(this.deps.lavalink, player as CustomPlayer, opts);
	}
	public async reconcileAfterResume(_player: Player): Promise<void> {}
	public isPreloaded(_guildId: string): boolean {
		return false;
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

	public consumePreloaded(_guildId: string): boolean {
		return false;
	}

	public consumeOverlapAbort(_guildId: string): boolean {
		return false;
	}

	public markUnmanaged(guildId: string): void {
		const gid = String(guildId);
		this.activeOverlaps.delete(gid);
		this.overlapStarts.delete(gid);
		this.pendingInvalidate.delete(gid);
	}

	public takePreloadedIdentifier(_guildId: string): string | null {
		return null;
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

	public async setCrossfade(player: Player, enabled: boolean, durationMs?: number): Promise<MixerStateResponse> {
		if (!enabled) await this.pushAutomixConfig(player, { automixEnabled: false, automixMaxTempoChange: 0.06, automixMinConfidence: 0.3 });
		const res = (await this.rawCall(player, '/mixer/crossfade', {
			method: 'POST',
			body: JSON.stringify({ guildId: String(player.guildId), enabled, durationMs })
		})) as MixerStateResponse;
		if ((player as CustomPlayer).mixerRuntime && (player.playing || player.paused || player.queue?.current)) {
			notifyQueueMutated(this.deps.lavalink, player as CustomPlayer, { force: true });
		}
		return res;
	}

	private async pushAutomixConfig(
		player: Player,
		settings: Pick<MixerSettings, 'automixEnabled' | 'automixMaxTempoChange' | 'automixMinConfidence'>
	): Promise<void> {
		const state = await this.getState(player);
		if (typeof state.bpmDetectionEnabled !== 'boolean' || typeof state.beatmatchEnabled !== 'boolean') {
			if (settings.automixEnabled) throw new AutomixUnsupportedError();
			return;
		}
		await this.rawCall(player, '/mixer/bpm', {
			method: 'POST',
			body: JSON.stringify({
				guildId: String(player.guildId),
				enabled: settings.automixEnabled,
				beatmatchEnabled: settings.automixEnabled,
				maxTempoChange: settings.automixMaxTempoChange,
				minConfidence: settings.automixMinConfidence
			})
		});
	}

	public async setAutomix(player: Player, settings: MixerSettings): Promise<void> {
		await this.pushAutomixConfig(player, settings);
		await this.rawCall(player, '/mixer/crossfade', {
			method: 'POST',
			body: JSON.stringify({
				guildId: String(player.guildId),
				enabled: settings.crossfadeEnabled || settings.automixEnabled,
				durationMs: Math.min(15000, Math.max(500, settings.crossfadeMs))
			})
		});
		if ((player as CustomPlayer).mixerRuntime && (player.playing || player.paused || player.queue?.current)) {
			notifyQueueMutated(this.deps.lavalink, player as CustomPlayer, { force: true });
		}
	}

	public async setNormalization(player: Player, enabled: boolean): Promise<MixerStateResponse> {
		return (await this.rawCall(player, '/mixer/normalization', {
			method: 'POST',
			body: JSON.stringify({ guildId: String(player.guildId), enabled })
		})) as MixerStateResponse;
	}
	public async setSilence(player: Player, enabled: boolean): Promise<MixerStateResponse> {
		return (await this.rawCall(player, '/mixer/silence', {
			method: 'POST',
			body: JSON.stringify({ guildId: String(player.guildId), enabled })
		})) as MixerStateResponse;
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
		const settings = await guildMixer.getMixerSettings(this.deps.guildService, player.guildId);
		await this.pushAutomixConfig(player, settings).catch((error: unknown) => {
			if (!(error instanceof AutomixUnsupportedError)) throw error;
			this.deps.logger.warn(`[mixer] AutoMix unavailable (guild ${player.guildId}): ${error.message}`);
		});
		const durationMs = Math.min(15000, Math.max(500, settings.crossfadeMs));
		await this.rawCall(player, '/mixer/crossfade', {
			method: 'POST',
			body: JSON.stringify({ guildId: String(player.guildId), enabled: settings.crossfadeEnabled, durationMs })
		});
		await this.pushNormalizationConfig(player, settings.normalizationEnabled);
		await this.pushSilenceConfig(player, settings.gaplessEnabled);
	}

	public async pushNormalizationConfig(player: Player, enabled?: boolean): Promise<void> {
		const normEnabled = enabled ?? (await guildMixer.getMixerSettings(this.deps.guildService, player.guildId)).normalizationEnabled;
		await this.rawCall(player, '/mixer/normalization', {
			method: 'POST',
			body: JSON.stringify({ guildId: String(player.guildId), enabled: normEnabled })
		});
	}

	public async pushSilenceConfig(player: Player, enabled?: boolean): Promise<void> {
		const silenceEnabled = enabled ?? (await guildMixer.getMixerSettings(this.deps.guildService, player.guildId)).gaplessEnabled;
		await this.rawCall(player, '/mixer/silence', {
			method: 'POST',
			body: JSON.stringify({ guildId: String(player.guildId), enabled: silenceEnabled })
		});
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
		channel?: 'both' | 'left' | 'right'
	): Promise<MixerAnnounceReceipt> {
		return (await this.rawCall(player, '/mixer/announce', {
			method: 'POST',
			body: JSON.stringify({
				guildId: String(player.guildId),
				identifier,
				duckLevel,
				...(mode ? { mode } : {}),
				...(channel && channel !== 'both' ? { channel } : {})
			})
		})) as MixerAnnounceReceipt;
	}
}
