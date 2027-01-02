import { Player, type LavalinkManager, SearchPlatform, Track, SearchResult, UnresolvedSearchResult, UnresolvedTrack } from 'lavalink-client';
import * as Sentry from '@sentry/node';
import { Client, PermissionsBitField } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { GuildService } from '../../../services/guildService.ts';
import { MUSIC_SEARCH_MESSAGES, type PlaySearchOutcome } from './play.ts';
import type { PlaylistLink } from '@sirubot/utils/playlistImport';
import { PLAYLIST_IMPORT_MESSAGES, type LoadedPlaylist } from './playlistImport.ts';
import { assertSafeMusicUrlTargets } from './queryGuard.ts';
import { isRelatedTrack, removeStaleRelatedTracks } from '../lavalink/autoPlayRelated.ts';
import { cancelPendingInvalidate, notifyQueueMutated } from '../lavalink/queue/queueWrapper.ts';
import { sendOverride } from '../lavalink/handlers/mixerHandlers.ts';
import { publishPlayerEnded } from '../lavalink/playerStatePublisher.ts';
import type { LavalinkDeps } from '../lavalink/deps.ts';
import { isSameEncodedTrack } from '../lavalink/trackEncoded.ts';
import { requesterIdOf } from '../lavalink/requester.ts';
import { destroyStoppedPlayer, type CustomPlayer } from '../lavalink/player/customPlayer.ts';
import type { MixerService } from './mixerService.ts';
import { arrangeQueue, type QueuePlacement } from './fairQueue.ts';
import { createQueueLock, type QueueLock } from './queueLock.ts';

export interface AudioServiceDeps {
	logger: AppLogger;
	guildService: GuildService;
	getAudio: () => LavalinkManager<CustomPlayer>;
	getClient: () => Client;
	getMixerService: () => MixerService;
	getPanelChannel?: (guildId: string) => Promise<string | null>;
	lavalink: LavalinkDeps;
}

/** A long list is fetched page by page, so it gets more time than a search. */
const PLAYLIST_LOAD_TIMEOUT_MS = 25_000;

/** Track and playlist fields this file reads from Lavalink's `GET /v4/loadtracks` answer. */
interface RawPlaylistLoad {
	loadType?: string;
	data?: {
		info?: { name?: string | null };
		pluginInfo?: { totalTracks?: unknown };
		tracks?: {
			info?: {
				identifier?: string;
				title?: string;
				author?: string;
				length?: number;
				isStream?: boolean;
				uri?: string | null;
				artworkUrl?: string | null;
				isrc?: string | null;
				sourceName?: string;
			};
		}[];
	};
}

type SearchedTrack = Track | UnresolvedTrack;
type SearchedPlaylist = NonNullable<SearchResult['playlist']>;

function toSearchOutcome(
	searchRes: SearchResult | UnresolvedSearchResult,
	context: { query: string; platform: SearchPlatform; guildId?: string }
): PlaySearchOutcome<SearchedTrack, SearchedPlaylist> {
	if (searchRes.loadType === 'error') {
		Sentry.captureException(new Error(`search loadType error (${context.platform}): ${context.query}`), {
			tags: { layer: 'player_search', ...(context.guildId ? { guild_id: context.guildId } : {}) }
		});
		throw new AppError('unavailable', MUSIC_SEARCH_MESSAGES.error(), { ephemeral: false });
	}
	if (searchRes.loadType === 'empty') throw new AppError('not_found', MUSIC_SEARCH_MESSAGES.empty());
	return {
		loadType: searchRes.loadType as PlaySearchOutcome<SearchedTrack, SearchedPlaylist>['loadType'],
		tracks: searchRes.tracks as SearchedTrack[],
		playlist: searchRes.playlist as SearchedPlaylist | null
	};
}

export class AudioService {
	/** Shared with queueControl so an insert cannot interleave with a shuffle or a move. */
	public readonly queueLock: QueueLock = createQueueLock();

	public constructor(private readonly deps: AudioServiceDeps) {}

	public async getOrCreatePlayer(
		guildId: string,
		voiceChannelId: string,
		textChannelId: string | null,
		options: { pinText?: boolean } = {}
	): Promise<Player> {
		const audio = this.deps.getAudio();
		const existing = audio.getPlayer(guildId);
		const defaultChannel = await this.deps.getPanelChannel?.(guildId).catch(() => null);
		if (defaultChannel) {
			textChannelId = defaultChannel;
			options = { ...options, pinText: true };
		}
		if (existing) {
			if ((options.pinText || !existing.textChannelId) && textChannelId) existing.textChannelId = textChannelId;
			const botInVoice = this.deps.getClient().guilds.cache.get(guildId)?.members.me?.voice.channelId;
			if (!botInVoice && !existing.resettingVoice && existing.voiceChannelId !== voiceChannelId) {
				existing.voiceChannelId = voiceChannelId;
				existing.options.voiceChannelId = voiceChannelId;
			}
			return existing;
		}
		return audio.createPlayer({
			guildId,
			voiceChannelId,
			textChannelId: textChannelId ?? undefined,
			selfDeaf: true,
			selfMute: false,
			instaUpdateFiltersFix: true,
			// filters op로 volume을 보내면 서버의 mixer 필터 키가 덮어써지므로 playerOptions로 보낸다.
			applyVolumeAsFilter: false
		});
	}

	public async connectPlayer(player: Player): Promise<void> {
		if (player.connected) return;
		try {
			await this.joinVoice(player);
		} catch (error) {
			if (!player.queue.current && player.queue.tracks.length === 0) {
				await player
					.destroy('ConnectFailed')
					.catch((cause: unknown) => this.deps.logger.warn(`[audio] 플레이어 정리 실패 (guild ${player.guildId}): ${cause}`));
			}
			throw error;
		}
	}

	private async joinVoice(player: Player): Promise<void> {
		const guild = this.deps.getClient().guilds.cache.get(player.guildId);
		const voiceChannelId = player.voiceChannelId;
		if (!voiceChannelId) throw new AppError('not_found', `${emoji('error')} 음성 채널 정보를 찾을 수 없어요.`);
		const voiceChannel = guild?.channels.cache.get(voiceChannelId);
		if (!voiceChannel || !voiceChannel.isVoiceBased()) throw new AppError('not_found', `${emoji('error')} 음성 채널을 찾을 수 없어요.`);

		const me = guild?.members.me;
		if (me) {
			const permissions = voiceChannel.permissionsFor(me);
			if (!permissions?.has(PermissionsBitField.Flags.Connect)) {
				throw new AppError('forbidden', `${emoji('error')} 음성 채널에 들어갈 권한이 없어요. 서버 관리자에게 부탁해 주세요.`);
			}
			if (!permissions?.has(PermissionsBitField.Flags.Speak)) {
				throw new AppError('forbidden', `${emoji('error')} 음성 채널에서 말할 권한이 없어요. 서버 관리자에게 부탁해 주세요.`);
			}
		}

		try {
			await player.connect();
		} catch (error) {
			if (error instanceof AppError) throw error;
			this.deps.logger.error(error as never);
			Sentry.captureException(error, {
				tags: { layer: 'player_connect', guild_id: String(player.guildId) }
			});
			throw new AppError('unavailable', `${emoji('error')} 음성 채널에 들어가지 못했어요. 잠시 후 다시 시도해 주세요.`, {
				cause: error,
				ephemeral: false
			});
		}
	}

	public async search(
		player: Player,
		query: string,
		platform: SearchPlatform,
		requester: { id: string; username: string }
	): Promise<PlaySearchOutcome<SearchedTrack, SearchedPlaylist>> {
		await assertSafeMusicUrlTargets(query);
		const searchRes = await player.search({ query, source: platform }, requester);
		return toSearchOutcome(searchRes, { query, platform, guildId: String(player.guildId) });
	}

	public async searchWithoutPlayer(
		query: string,
		platform: SearchPlatform,
		requester: { id: string; username: string }
	): Promise<PlaySearchOutcome<SearchedTrack, SearchedPlaylist>> {
		await assertSafeMusicUrlTargets(query);
		const node = this.findConnectedNode();
		if (!node) throw new AppError('unavailable', MUSIC_SEARCH_MESSAGES.noNode(), { ephemeral: true });
		const searchRes = await node.search({ query, source: platform }, requester);
		return toSearchOutcome(searchRes, { query, platform });
	}

	/**
	 * Reads the raw answer instead of `node.search`: that drops `totalTracks` and rejects tracks without an encoded string.
	 * Returns null when the node found no such playlist.
	 */
	public async loadPlaylist(link: PlaylistLink): Promise<LoadedPlaylist | null> {
		const connected = [...this.deps.getAudio().nodeManager.nodes.values()].filter((node) => node.connected);
		if (!connected.length) throw new AppError('unavailable', MUSIC_SEARCH_MESSAGES.noNode());
		const node = connected.find((candidate) => candidate.info?.sourceManagers?.includes(link.source));
		if (!node) throw new AppError('not_found', PLAYLIST_IMPORT_MESSAGES.unsupported(link.source), { code: 'source_unsupported' });

		const raw = (await node
			.request(`/loadtracks?identifier=${encodeURIComponent(link.url)}`, (options) => {
				options.signal = AbortSignal.timeout(PLAYLIST_LOAD_TIMEOUT_MS);
			})
			.catch((error: unknown) => {
				this.deps.logger.warn(
					`[audio] 플레이리스트 불러오기 실패 (${link.source}): ${error instanceof Error ? error.message : String(error)}`
				);
				throw new AppError('unavailable', PLAYLIST_IMPORT_MESSAGES.loadFailed(), { cause: error });
			})) as RawPlaylistLoad | undefined;

		// `node.request` does not reject on a 4xx or 5xx answer; its body just has no loadType.
		if (!raw?.loadType) {
			this.deps.logger.warn(`[audio] 플레이리스트 불러오기 실패 (${link.source}): 음악 서버의 오류 응답`);
			throw new AppError('unavailable', PLAYLIST_IMPORT_MESSAGES.loadFailed());
		}
		if (raw.loadType !== 'playlist') {
			if (raw.loadType === 'error') this.deps.logger.warn(`[audio] 플레이리스트를 읽지 못했어요 (${link.source} ${link.kind})`);
			return null;
		}
		const tracks = raw.data?.tracks ?? [];
		const total = raw.data?.pluginInfo?.totalTracks;
		return {
			name: raw.data?.info?.name ?? '',
			tracks: tracks.map(({ info = {} }) => ({
				info: {
					identifier: info.identifier,
					title: info.title,
					author: info.author,
					duration: info.isStream ? 0 : info.length,
					uri: info.uri ?? undefined,
					artworkUrl: info.artworkUrl ?? null,
					isrc: info.isrc ?? null,
					sourceName: info.sourceName
				}
			})) as LoadedPlaylist['tracks'],
			total: typeof total === 'number' && total > tracks.length ? total : tracks.length
		};
	}

	private findConnectedNode() {
		for (const node of this.deps.getAudio().nodeManager.nodes.values()) {
			if (node.connected) return node;
		}
		return null;
	}

	public async ensurePlayback(player: Player): Promise<void> {
		if (player.playing) return;
		// play()는 곡을 처음부터 다시 보내므로, 서버에 큐의 현재 곡이 남아 있으면 이어서 재생하거나 playing 플래그만 보정한다.
		(player as CustomPlayer).transitionState.stopByCommand = false;
		const serverPlayer = await player.node.fetchPlayer(String(player.guildId)).catch(() => null);
		const queued = player.queue.current?.encoded;
		if (serverPlayer && !('status' in serverPlayer) && serverPlayer.track && queued && isSameEncodedTrack(serverPlayer.track.encoded, queued)) {
			if (player.paused) {
				await player.resume();
				return;
			}
			if (!serverPlayer.paused) {
				player.playing = true;
				return;
			}
		}
		// mixer 필터는 play op보다 먼저 도착해야 트랙 시작 시의 필터 체인에 포함된다.
		await this.deps.getMixerService().primeForPlay(player);
		await player.play(player.paused ? { paused: false } : undefined);
	}

	public async playPrevious(player: CustomPlayer): Promise<Track | UnresolvedTrack> {
		const previousTrack = player.queue.previous[0];
		if (player.queue.current) {
			player.queue.tracks.unshift(player.queue.current);
		}
		player.queue.previous.shift();
		player.queue.current = previousTrack as Track;
		if (player.transitionState) {
			player.transitionState.confirmedNowPlaying = previousTrack as Track;
		}
		notifyQueueMutated(this.deps.lavalink, player, { invalidate: false, bumpEpoch: true, force: true });
		cancelPendingInvalidate(player);
		void player.queue?.utils?.save?.()?.catch(() => null);
		await this.deps.getMixerService().primeForPlay(player);
		try {
			await sendOverride(this.deps.lavalink, player, 'PLAY_NOW', previousTrack.encoded ?? null);
		} catch (error: unknown) {
			await player.play({ clientTrack: previousTrack }).catch(() => {
				throw error;
			});
		}
		return previousTrack;
	}

	public async stopPlayback(player: CustomPlayer): Promise<void> {
		player.transitionState.stopByCommand = true;
		if (Array.isArray(player.queue?.tracks)) {
			player.queue.tracks.splice(0, player.queue.tracks.length);
		}
		player.queue.current = null;
		// Frames built before playerDestroy read the now-playing track from transitionState, not queue.current.
		player.transitionState.confirmedNowPlaying = null;
		player.transitionState.lastStartedEncoded = null;
		player.transitionState.serverConsumedTrack = null;
		player.playing = false;
		notifyQueueMutated(this.deps.lavalink, player, { invalidate: false, bumpEpoch: true, force: true });
		cancelPendingInvalidate(player);
		try {
			await sendOverride(this.deps.lavalink, player, 'STOP', null).catch(() => null);
			await destroyStoppedPlayer(player);
		} finally {
			// destroyStoppedPlayer swallows a failed destroy(), and then playerDestroy (the usual `ended` source) never fires.
			publishPlayerEnded(this.deps.lavalink, player);
		}
	}

	public async enqueueTrack(
		player: Player,
		track: Track | UnresolvedTrack | (Track | UnresolvedTrack)[],
		{ placement = 'end' }: { placement?: QueuePlacement } = {}
	): Promise<{ wasIdle: boolean }> {
		const fair = await this.isFairQueue(String(player.guildId));
		const { wasIdle, interrupt, forcePreload } = await this.queueLock(String(player.guildId), () =>
			this.insertTracks(player, track, { fair, placement })
		);

		if (interrupt) {
			await this.deps.getMixerService().primeForPlay(player);
			try {
				await sendOverride(this.deps.lavalink, player as CustomPlayer, 'PLAY_NOW', (interrupt as Track).encoded ?? null);
			} catch {
				await player.play({ clientTrack: interrupt as Track, paused: false });
			}
		} else if (!wasIdle) {
			this.preloadAfterQueueChange(player, forcePreload);
		}
		return { wasIdle };
	}

	private async insertTracks(
		player: Player,
		track: Track | UnresolvedTrack | (Track | UnresolvedTrack)[],
		order: { fair: boolean; placement: QueuePlacement }
	): Promise<{ wasIdle: boolean; interrupt: Track | UnresolvedTrack | null; forcePreload: boolean }> {
		const wasIdle = player.queue.current === null && !player.playing;
		const customPlayer = player as CustomPlayer;
		const firstBeforeAdd = player.queue.tracks[0];
		const consumedTrack = customPlayer.transitionState?.serverConsumedTrack ?? null;
		const overlapTrackId = this.deps.getMixerService().getOverlapTrackIdentifier(String(player.guildId));
		const firstIsRelated =
			isRelatedTrack(firstBeforeAdd) ||
			isRelatedTrack(consumedTrack) ||
			(overlapTrackId !== null && firstBeforeAdd?.info?.identifier === overlapTrackId && isRelatedTrack(firstBeforeAdd));
		const inCrossfadeTransition =
			this.deps.getMixerService().isOverlapActive(String(player.guildId)) || customPlayer.transitionState?.preloadConsumedAt != null;
		const shouldInterruptRelatedCrossfade = !wasIdle && firstIsRelated && inCrossfadeTransition;

		const added = [track].flat();
		for (const one of added) customPlayer.requesters?.remember(one);
		await player.queue.add(track);
		const removedRelated = await removeStaleRelatedTracks(this.deps.lavalink, player);
		if (order.fair || order.placement === 'next') await this.reorderAdded(player, added, firstBeforeAdd, order);

		let interrupt: Track | UnresolvedTrack | null = null;
		if (shouldInterruptRelatedCrossfade && player.queue.tracks.length > 0) {
			// 추천곡 크로스페이드를 끊고 유저 곡으로 즉시 교체한다.
			const spliced = await player.queue.splice(0, 1);
			interrupt = ((Array.isArray(spliced) ? spliced[0] : spliced) as Track | UnresolvedTrack | null | undefined) ?? null;
			if (interrupt) {
				if (player.queue.current && !isRelatedTrack(player.queue.current) && Array.isArray(player.queue.previous)) {
					player.queue.previous.unshift(player.queue.current);
					while (player.queue.previous.length > 25) player.queue.previous.pop();
				}
				player.queue.current = interrupt as Track;
				if (customPlayer.transitionState) {
					customPlayer.transitionState.preloadConsumedAt = null;
					customPlayer.transitionState.serverConsumedTrack = null;
					customPlayer.transitionState.confirmedNowPlaying = interrupt as Track;
				}
				notifyQueueMutated(this.deps.lavalink, customPlayer, { invalidate: false, bumpEpoch: true, force: true });
				cancelPendingInvalidate(customPlayer);
			}
		}
		const headChanged = firstBeforeAdd !== undefined && player.queue.tracks[0] !== firstBeforeAdd;
		return {
			wasIdle,
			interrupt,
			forcePreload: removedRelated > 0 || headChanged
		};
	}

	private async reorderAdded(
		player: Player,
		added: (Track | UnresolvedTrack)[],
		firstBeforeAdd: Track | UnresolvedTrack | undefined,
		order: { fair: boolean; placement: QueuePlacement }
	): Promise<void> {
		const addedSet = new Set(added);
		const tracks = [...player.queue.tracks];
		const existing = tracks.filter((track) => !addedSet.has(track));
		const inserted = tracks.filter((track) => addedSet.has(track));
		const arranged = arrangeQueue(existing, inserted, {
			...order,
			requesterOf: (track) => requesterIdOf(track as Track),
			currentRequester: requesterIdOf(player.queue.current),
			pinned: existing[0] !== undefined && existing[0] === firstBeforeAdd ? this.consumedHeadCount(player) : 0
		});
		if (arranged.some((track, index) => track !== tracks[index])) await player.queue.splice(0, tracks.length, arranged);
	}

	/** 1 while the music server already took the first queued track, during a crossfade into it. */
	public consumedHeadCount(player: Player): number {
		const head = player.queue.tracks[0];
		if (!head) return 0;
		const transition = (player as CustomPlayer).transitionState;
		if (transition?.preloadConsumedAt != null || transition?.serverConsumedTrack === head) return 1;
		const mixer = this.deps.getMixerService();
		if (!mixer.isOverlapActive(String(player.guildId))) return 0;
		const overlapTrackId = mixer.getOverlapTrackIdentifier(String(player.guildId));
		return overlapTrackId === null || head.info.identifier === overlapTrackId ? 1 : 0;
	}

	private async isFairQueue(guildId: string): Promise<boolean> {
		try {
			return (await this.deps.guildService.getGuild(guildId))?.fairQueueEnabled === true;
		} catch (error) {
			this.deps.logger.warn(`[audio] 번갈아 재생 설정 확인 실패 (guild ${guildId}): ${error}`);
			return false;
		}
	}

	public async isControllerEnabled(guildId: string): Promise<boolean> {
		try {
			const guild = await this.deps.guildService.getGuild(guildId);
			return guild?.enableController !== false;
		} catch {
			return false;
		}
	}

	/**
	 * 일시정지 중에도 playing이 false이므로 paused를 함께 확인해 다음 곡 슬롯을 재예열한다.
	 * 추천곡을 걷어냈을 때(forceInvalidate)는 playing 플래그와 상관없이 invalidate한다: 노드 재연결이나
	 * 늦게 온 queueEnd 뒤에는 소리가 나는 중에도 playing이 false로 남을 수 있고, 그대로 두면 믹서에
	 * arm된 추천곡이 신청곡보다 먼저 재생된다.
	 */
	private preloadAfterQueueChange(player: Player, forceInvalidate = false): void {
		if (!player.queue.current) return;
		if (!forceInvalidate && !player.playing && !player.paused) return;
		void this.deps
			.getMixerService()
			.preloadUpcoming(player, forceInvalidate ? { force: true } : undefined)
			.catch((error) => {
				this.deps.logger.warn(`[mixer] preload after queue change failed (guild ${player.guildId}): ${error}`);
			});
	}
}
