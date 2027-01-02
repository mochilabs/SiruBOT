import { resolveYouTubeVideoId, type SponsorBlockSkipSegment } from '@sirubot/utils';
import type { Client, MessageCreateOptions } from 'discord.js';
import type { Track } from 'lavalink-client';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { getTargetNextTrack, notifyQueueMutated } from '../lavalink/queue/queueWrapper.ts';
import { fetchSponsorBlockSegments } from '../../../services/dataApiClient.ts';
import type { MixerSettings } from '../../../services/guildSettings/types.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';
import type { GuildService } from '../../../services/guildService.ts';
import type { MixerService } from './mixerService.ts';
import type { LavalinkDeps } from '../lavalink/deps.ts';
import { isSameEncodedTrack, normalizeTrackEncoded } from '../lavalink/trackEncoded.ts';
import type { MixerNeedNextEventPayload } from '../lavalink/handlers/mixerHandlers.ts';

const LOOKUP_TTL_MS = 10 * 60_000;
const INTRO_TOLERANCE_MS = 500;
const MAX_LOCAL_ENTRIES = 256;

interface PlaybackState {
	track: Track;
	segments: SponsorBlockSkipSegment[];
	categories: Set<string>;
	timer: NodeJS.Timeout | null;
	busy: boolean;
	lastSkipEnd: number;
	crossfadeMs: number;
	outroArmTimer: NodeJS.Timeout | null;
	lastOutroArmKey: string | null;
}

export interface SponsorBlockMessagePort {
	skipNotice(category: string): MessageCreateOptions;
}

export interface SponsorBlockServiceDeps {
	logger: AppLogger;
	guildService: GuildService;
	getMixerSettings: (guildId: string) => Promise<Pick<MixerSettings, 'crossfadeEnabled' | 'automixEnabled' | 'crossfadeMs'>>;
	messages: SponsorBlockMessagePort;
	getClient: () => Client;
	getMixerService: () => MixerService;
	lavalink: LavalinkDeps;
	armNextTrack: (player: CustomPlayer, event: MixerNeedNextEventPayload) => Promise<void>;
}

export class SponsorBlockService implements Stoppable {
	public readonly name = '스폰서블록 타이머';
	private stopped = false;
	private readonly lookups = new Map<string, { expiresAt: number; promise: Promise<SponsorBlockSkipSegment[]> }>();
	private readonly playback = new Map<CustomPlayer, PlaybackState>();
	private readonly noticeDeleteTimers = new Set<ReturnType<typeof setTimeout>>();

	public constructor(private readonly deps: SponsorBlockServiceDeps) {}

	private notifySkip(player: CustomPlayer, category: string): void {
		if (this.stopped || !player.textChannelId) return;
		const channel = this.deps.getClient().channels.cache.get(player.textChannelId);
		if (!channel?.isSendable()) return;
		void channel
			.send(this.deps.messages.skipNotice(category))
			.then((message) => {
				if (this.stopped) return;
				const timer = setTimeout(() => {
					this.noticeDeleteTimers.delete(timer);
					void message.delete().catch(() => null);
				}, 3_000);
				this.noticeDeleteTimers.add(timer);
			})
			.catch(() => null);
	}

	private lookup(videoId: string): Promise<SponsorBlockSkipSegment[]> {
		const cached = this.lookups.get(videoId);
		if (cached && cached.expiresAt > Date.now()) return cached.promise;
		const promise = fetchSponsorBlockSegments(videoId).catch((error: unknown) => {
			this.lookups.delete(videoId);
			throw error;
		});
		this.lookups.set(videoId, { expiresAt: Date.now() + LOOKUP_TTL_MS, promise });
		if (this.lookups.size > MAX_LOCAL_ENTRIES) this.lookups.delete(this.lookups.keys().next().value!);
		return promise;
	}

	public prefetch(track: Track | null): void {
		const videoId = resolveYouTubeVideoId(track);
		if (videoId) void this.lookup(videoId).catch(() => null);
	}

	public async incomingStartPositionMs(player: CustomPlayer, track: Track): Promise<number | undefined> {
		const videoId = resolveYouTubeVideoId(track);
		if (!videoId || track.info.isStream || !track.info.isSeekable) return undefined;
		const [guild, segments] = await Promise.all([this.deps.guildService.getGuild(player.guildId), this.lookup(videoId)]);
		const categories = new Set<string>(guild.sponsorBlockSegments);
		if (!categories.size) return undefined;
		let end = 0;
		for (const segment of segments.filter((s) => categories.has(s.category)).sort((a, b) => a.startMs - b.startMs)) {
			if (segment.startMs > end + INTRO_TOLERANCE_MS) break;
			end = Math.max(end, segment.endMs);
		}
		const duration = track.info.duration ?? 0;
		return end > 0 && end < duration - 500 ? end : undefined;
	}

	public outgoingEndPositionMs(player: CustomPlayer): number | undefined {
		const state = this.playback.get(player);
		if (!state || !isSameEncodedTrack(player.queue.current?.encoded, state.track.encoded) || !state.categories.has('outro')) return undefined;
		const duration = state.track.info.duration ?? 0;
		const outro = state.segments
			.filter((s) => s.category === 'outro' && s.endMs >= duration - 2_000 && s.startMs > 500 && s.startMs < duration - 500)
			.sort((a, b) => a.startMs - b.startMs)[0];
		if (!outro || outro.startMs <= (player.position ?? 0) + Math.max(500, state.crossfadeMs + 500)) return undefined;
		return outro.startMs;
	}

	/** `startedAtMs` is where the mixer began the track; segments ending by then were already skipped. */
	public startTrack(player: CustomPlayer, track: Track | null, startedAtMs?: number): void {
		this.stop(player);
		if (this.stopped) return;
		const videoId = resolveYouTubeVideoId(track);
		if (!track || !videoId || track.info.isStream || !track.info.isSeekable) return;
		const state: PlaybackState = {
			track,
			segments: [],
			categories: new Set(),
			timer: null,
			busy: false,
			lastSkipEnd: startedAtMs ?? -1,
			crossfadeMs: 0,
			outroArmTimer: null,
			lastOutroArmKey: null
		};
		this.playback.set(player, state);
		void Promise.all([
			this.deps.guildService.getGuild(player.guildId),
			this.lookup(videoId),
			this.deps.getMixerSettings(player.guildId).catch(() => null)
		])
			.then(([guild, segments, mixer]) => {
				if (this.playback.get(player) !== state) return;
				state.categories = new Set(guild.sponsorBlockSegments);
				state.segments = segments;
				state.crossfadeMs = mixer?.crossfadeEnabled ? mixer.crossfadeMs : 0;
				this.tick(player);
				this.queueChanged(player);
			})
			.catch((error: unknown) => this.deps.logger.debug(`[SponsorBlock] lookup failed for ${videoId}: ${String(error)}`));
	}

	public refreshSettings(player: CustomPlayer): Promise<void> {
		const state = this.playback.get(player);
		if (!state) return Promise.resolve();
		return Promise.all([this.deps.guildService.getGuild(player.guildId), this.deps.getMixerSettings(player.guildId).catch(() => null)])
			.then(([guild, mixer]) => {
				if (this.playback.get(player) !== state) return;
				const hadOutroArm = state.lastOutroArmKey !== null;
				const hadIntro = state.categories.has('intro');
				const hadOutro = state.categories.has('outro');
				const prevCrossfadeMs = state.crossfadeMs;
				state.categories = new Set(guild.sponsorBlockSegments);
				state.crossfadeMs = mixer?.crossfadeEnabled ? mixer.crossfadeMs : 0;
				const hasIntro = state.categories.has('intro');
				const hasOutro = state.categories.has('outro');
				this.tick(player);
				if (hadOutroArm && !hasOutro) {
					state.lastOutroArmKey = null;
					notifyQueueMutated(this.deps.lavalink, player, { force: true });
				} else if (getTargetNextTrack(player) && (hadIntro !== hasIntro || hadOutro !== hasOutro || prevCrossfadeMs !== state.crossfadeMs)) {
					if (!hasOutro) state.lastOutroArmKey = null;
					notifyQueueMutated(this.deps.lavalink, player, { force: true });
				} else {
					this.queueChanged(player);
				}
			})
			.catch(() => undefined);
	}

	public stop(): Promise<void>;
	public stop(player: CustomPlayer): void;
	public stop(player?: CustomPlayer): Promise<void> | void {
		if (player) {
			const state = this.playback.get(player);
			if (state?.timer) clearTimeout(state.timer);
			if (state?.outroArmTimer) clearTimeout(state.outroArmTimer);
			this.playback.delete(player);
			return;
		}
		this.stopped = true;
		for (const [trackedPlayer, state] of this.playback) {
			if (state.timer) clearTimeout(state.timer);
			if (state.outroArmTimer) clearTimeout(state.outroArmTimer);
			this.playback.delete(trackedPlayer);
		}
		for (const timer of this.noticeDeleteTimers) clearTimeout(timer);
		this.noticeDeleteTimers.clear();
		return Promise.resolve();
	}

	public queueChanged(player: CustomPlayer): void {
		const state = this.playback.get(player);
		if (!state) return;
		if (state.outroArmTimer) clearTimeout(state.outroArmTimer);
		state.outroArmTimer = null;
		const target = getTargetNextTrack(player);
		const currentEncoded = state.track.encoded;
		const end = target && this.outgoingEndPositionMs(player);
		if (!target?.encoded || !currentEncoded || !end || this.deps.getMixerService().isOverlapActive(player.guildId)) return;
		const key = `${player.currentEpoch}:${normalizeTrackEncoded(target.encoded)}:${end}`;
		if (key === state.lastOutroArmKey) return;
		state.outroArmTimer = setTimeout(() => {
			state.outroArmTimer = null;
			if (
				this.playback.get(player) !== state ||
				!isSameEncodedTrack(getTargetNextTrack(player)?.encoded, target.encoded) ||
				this.outgoingEndPositionMs(player) !== end
			)
				return;
			state.lastOutroArmKey = key;
			void this.deps
				.armNextTrack(player, {
					remainingMs: (state.track.info.duration ?? 0) - (player.position ?? 0),
					currentTrackEncoded: currentEncoded
				})
				.catch((error: unknown) => this.deps.logger.warn(`[SponsorBlock] early outro arm failed in ${player.guildId}: ${String(error)}`));
		}, 75);
	}

	public tick(player: CustomPlayer): void {
		const state = this.playback.get(player);
		if (!state) return;
		if (state.timer) clearTimeout(state.timer);
		state.timer = null;
		if (!player.playing || player.paused || !isSameEncodedTrack(player.queue.current?.encoded, state.track.encoded) || state.busy) return;
		const position = player.position ?? 0;
		const duration = state.track.info.duration ?? 0;
		const boundary = duration - state.crossfadeMs;
		const segment = state.segments
			.filter((s) => state.categories.has(s.category) && s.endMs > position && s.endMs > state.lastSkipEnd)
			.sort((a, b) => a.startMs - b.startMs)[0];
		if (!segment) return;
		if (segment.startMs <= position + 150) {
			if (
				this.deps.getMixerService().isOverlapActive(player.guildId) ||
				(state.crossfadeMs > 0 && getTargetNextTrack(player) && segment.endMs > boundary)
			)
				return;
			state.busy = true;
			state.lastSkipEnd = segment.endMs;
			void player
				.seek(segment.endMs)
				.then(() => {
					if (this.playback.get(player) === state) {
						this.deps.logger.info(`[SponsorBlock] skipped ${segment.category} in ${player.guildId}`);
						this.notifySkip(player, segment.category);
					}
				})
				.catch((error: unknown) => {
					state.lastSkipEnd = -1;
					this.deps.logger.warn(`[SponsorBlock] seek failed in ${player.guildId}: ${String(error)}`);
				})
				.finally(() => {
					state.busy = false;
					if (this.playback.get(player) === state) this.tick(player);
				});
			return;
		}
		state.timer = setTimeout(() => this.tick(player), Math.min(30_000, Math.max(100, segment.startMs - position)));
	}
}
