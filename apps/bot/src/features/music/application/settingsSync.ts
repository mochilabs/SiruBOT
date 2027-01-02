import { enqueueOperation } from '@sirubot/utils';
import { MIXER_SETTING_KEYS, MUSIC_LIVE_SETTING_KEYS, normalizeRepeatMode } from '@sirubot/utils/guildSettingsContract';
import type { Track } from 'lavalink-client';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { getUserQueuedTracks } from '../lavalink/autoPlayRelated.ts';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { isPlayerDestroying } from '../lavalink/playerStatePublisher.ts';
import { isTtsClip } from '../lavalink/requester.ts';

const MIXER_KEY_SET = new Set<string>(MIXER_SETTING_KEYS);
const MUSIC_LIVE_KEY_SET = new Set<string>(MUSIC_LIVE_SETTING_KEYS);

export interface GuildMusicLiveSettings {
	repeat: string;
	related: boolean;
	volume: number;
	enableController: boolean;
}

export interface MusicSettingsSyncDeps {
	logger: AppLogger;
	getPlayer: (guildId: string) => CustomPlayer | undefined;
	getGuildSettings: (guildId: string) => Promise<GuildMusicLiveSettings>;
	isPinnedPanelChannel: (guildId: string, textChannelId: string) => Promise<boolean>;
	mixer: {
		pushCrossfadeConfig: (player: CustomPlayer) => Promise<void>;
		preloadUpcoming: (player: CustomPlayer, opts?: { force?: boolean }) => Promise<void>;
	};
	sponsorBlock: {
		refreshSettings: (player: CustomPlayer) => Promise<void> | void;
	};
	related: {
		queueUpfront: (player: CustomPlayer, currentTrack: Track) => Promise<Track | null>;
		removeStale: (player: CustomPlayer) => Promise<number>;
	};
	notifier: {
		sendController: (player: CustomPlayer) => Promise<void>;
		deleteController: (player: CustomPlayer) => Promise<void>;
		updateController: (player: CustomPlayer) => void;
	};
	savePlayer: (player: CustomPlayer) => Promise<unknown>;
	publishPlayerState: (player: CustomPlayer, source: string) => void;
}

export interface MusicSettingsSyncService {
	syncFromInvalidation(guildId: string, changedKeys?: readonly string[], reason?: unknown): Promise<void>;
}

function resolveSyncKeys(changedKeys: readonly string[] | undefined, reason: unknown): Set<string> | null {
	if (changedKeys && changedKeys.length > 0) {
		const matched = changedKeys.filter((key) => MUSIC_LIVE_KEY_SET.has(key));
		return matched.length > 0 ? new Set(matched) : null;
	}
	if (reason === 'mixer') return new Set<string>(MIXER_SETTING_KEYS);
	if (reason === 'music') return new Set<string>(MUSIC_LIVE_SETTING_KEYS);
	return null;
}

function isPlayerActive(player: CustomPlayer | undefined): player is CustomPlayer {
	return Boolean(player) && !isPlayerDestroying(player!);
}

export function createMusicSettingsSync(deps: MusicSettingsSyncDeps): MusicSettingsSyncService {
	const guildChains = new Map<string, Promise<void>>();

	async function applyToPlayer(guildId: string, keys: Set<string>): Promise<void> {
		const initial = deps.getPlayer(guildId);
		if (!isPlayerActive(initial)) return;

		const settings = await deps.getGuildSettings(guildId);
		const player = deps.getPlayer(guildId);
		if (!isPlayerActive(player)) return;

		let needsMixerPreload = false;
		let needsSponsorBlockRefresh = false;
		let needsRelatedUpfront = false;
		let needsPlayerStatePublish = false;
		let needsControllerUpdate = false;
		let needsPlayerSave = false;
		let sentNewController = false;

		if ([...keys].some((key) => MIXER_KEY_SET.has(key))) {
			await deps.mixer.pushCrossfadeConfig(player);
			needsMixerPreload = true;
			needsSponsorBlockRefresh = true;
		}

		if (keys.has('volume') && player.volume !== settings.volume) {
			await player.setVolume(settings.volume);
			needsPlayerStatePublish = true;
			needsControllerUpdate = true;
			needsPlayerSave = true;
		}

		if (keys.has('repeat')) {
			const nextRepeat = normalizeRepeatMode(settings.repeat);
			if (player.repeatMode !== nextRepeat) {
				await player.setRepeatMode(nextRepeat);
				needsMixerPreload = true;
				needsPlayerStatePublish = true;
				needsControllerUpdate = true;
				needsPlayerSave = true;

				if (nextRepeat !== 'off') {
					const removed = await deps.related.removeStale(player);
					if (removed > 0) await player.queue?.utils?.save?.()?.catch(() => null);
				} else if (settings.related) {
					needsRelatedUpfront = true;
				}
			}
		}

		if (keys.has('related')) {
			if (settings.related) {
				needsRelatedUpfront = true;
			} else {
				const removed = await deps.related.removeStale(player);
				if (removed > 0) {
					await player.queue?.utils?.save?.()?.catch(() => null);
					needsMixerPreload = true;
					needsControllerUpdate = true;
					needsPlayerStatePublish = true;
				}
			}
		}

		if (keys.has('panelLyrics')) needsControllerUpdate = true;

		if (keys.has('sponsorBlockSegments')) {
			needsSponsorBlockRefresh = true;
		}

		if (keys.has('enableController') && isPlayerActive(player) && deps.getPlayer(guildId) === player) {
			if (!settings.enableController) {
				if (player.controller || player.messageId) {
					const pinned = Boolean(player.textChannelId) && (await deps.isPinnedPanelChannel(guildId, player.textChannelId!));
					if (!pinned) await deps.notifier.deleteController(player);
				}
			} else {
				const current = player.queue?.current;
				if (
					!player.controller &&
					!player.messageId &&
					player.textChannelId &&
					current &&
					!isTtsClip(current) &&
					(player.playing || player.paused)
				) {
					await deps.notifier.sendController(player);
					sentNewController = true;
				}
			}
		}

		if (!isPlayerActive(player) || deps.getPlayer(guildId) !== player) return;

		if (needsSponsorBlockRefresh) {
			await deps.sponsorBlock.refreshSettings(player);
		}

		if (needsRelatedUpfront) {
			const current = player.queue?.current as Track | null | undefined;
			if (
				player.repeatMode === 'off' &&
				(player.playing || player.paused) &&
				current &&
				!isTtsClip(current) &&
				getUserQueuedTracks(player).length === 0 &&
				player.queue.tracks.length === 0
			) {
				await deps.related.queueUpfront(player, current).catch((error) => {
					deps.logger.warn(
						`[settingsSync] related pre-add failed (guild ${guildId}): ${error instanceof Error ? error.message : String(error)}`
					);
				});
			}
		}

		if (needsMixerPreload) {
			await deps.mixer.preloadUpcoming(player, { force: true }).catch(() => null);
		}

		if (needsPlayerSave) {
			await deps.savePlayer(player).catch(() => null);
		}

		if (needsPlayerStatePublish) {
			deps.publishPlayerState(player, 'settingsSync');
		}

		if (needsControllerUpdate && !sentNewController) {
			deps.notifier.updateController(player);
		}

		deps.logger.debug(`음악 설정을 재생 중 플레이어에 적용: ${guildId} (${[...keys].join(', ')})`);
	}

	return {
		async syncFromInvalidation(guildId, changedKeys, reason) {
			const keys = resolveSyncKeys(changedKeys, reason);
			if (!keys) return;
			if (!isPlayerActive(deps.getPlayer(guildId))) return;

			await enqueueOperation(guildChains, guildId, async () => {
				try {
					await applyToPlayer(guildId, keys);
				} catch (error) {
					deps.logger.warn(`음악 설정 라이브 적용 실패 (guild ${guildId}): ${error instanceof Error ? error.message : String(error)}`);
				}
			});
		}
	};
}
