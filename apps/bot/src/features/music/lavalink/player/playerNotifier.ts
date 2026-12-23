import { ILogObj, Logger } from 'tslog';
import { AppError } from '../../../../lib/appError.ts';
import type { Stoppable } from '../../../../lib/lifecycle.ts';
import { ChatInputCommandInteraction, MessageFlags, type Message } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { Guild } from '@sirubot/prisma';

import { CustomPlayer } from './customPlayer.ts';
import { nowPlayingTrack } from './nowPlaying.ts';
import { buildControllerCardPayload } from './controllerPayload.ts';
import { clearNowPlayingCard, getCachedNowPlayingCard, getNowPlayingCardKey, resolveNowPlayingCard } from './nowPlayingCard.ts';
import { ControllerSendQueue } from './controllerSendQueue.ts';
import { buildIdlePanelView, fetchPinnedPanelMessage, isPinnedPanelChannel, syncPinnedPanel } from './pinnedPanelSync.ts';
import { lavalinkConfig, type LavalinkDeps } from '../deps.ts';
import { normalizeTrackEncoded } from '../trackEncoded.ts';
import { thrownCode, thrownMessage } from '../../../../lib/thrownError.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';

type ControllerOptions = Pick<Guild, 'enableController' | 'volume'>;

export class PlayerNotifier implements Stoppable {
	public readonly name = '플레이어 컨트롤러 갱신';
	private stopped = false;
	private logger: Logger<ILogObj>;
	private readonly sendQueue: ControllerSendQueue;
	private debounceTimers: Map<string, NodeJS.Timeout> = new Map();
	private readonly pendingUpdates = new Map<string, CustomPlayer>();
	private readonly updateDrainQueued = new Set<string>();
	private readonly updateRevisions = new Map<string, number>();
	private readonly cardRefreshes = new Map<string, { messageId: string; trackKey: string }>();
	private readonly renderedSignatures = new WeakMap<Message, string>();
	private readonly cardTrackKeys = new WeakMap<Message, string>();
	private readonly filterIndicatorTimers = new Map<string, NodeJS.Timeout>();
	private readonly progressTicks = new Map<string, NodeJS.Timeout>();
	private readonly controllerVersions = new WeakMap<CustomPlayer, number>();
	private readonly destroyedPlayers = new WeakSet<CustomPlayer>();

	private get DEBOUNCE_MS(): number {
		return lavalinkConfig(this.deps).notifier.debounceMs;
	}
	private get PROGRESS_TICK_MS(): number {
		return lavalinkConfig(this.deps).notifier.progressTickMs;
	}

	constructor(private readonly deps: LavalinkDeps) {
		this.logger = deps.logger.getSubLogger({ name: 'playerNotifier' });
		this.sendQueue = new ControllerSendQueue(this.logger, () => lavalinkConfig(this.deps).notifier.operationTimeoutMs);
	}

	public sendController(player: CustomPlayer, interaction?: ChatInputCommandInteraction): Promise<void> {
		if (this.stopped) return Promise.resolve();
		const version = this.controllerVersions.get(player) ?? 0;
		return this.sendQueue.enqueueSend(player.guildId, Boolean(interaction), (ticket) =>
			this.sendControllerNow(player, interaction, version, ticket)
		);
	}

	private canSend(player: CustomPlayer, version: number, interaction?: ChatInputCommandInteraction): boolean {
		if (!this.stopped && !this.destroyedPlayers.has(player) && (this.controllerVersions.get(player) ?? 0) === version) return true;
		if (interaction) {
			throw new AppError('conflict', `${emoji('info')} 재생 상태가 바뀌었어요. \`/현재곡\`으로 다시 확인해 주세요.`, { ephemeral: true });
		}
		return false;
	}

	private async sendControllerNow(
		player: CustomPlayer,
		interaction?: ChatInputCommandInteraction,
		version = this.controllerVersions.get(player) ?? 0,
		ticket = this.sendQueue.nextTicket(player.guildId, Boolean(interaction))
	): Promise<void> {
		const superseded = () => this.sendQueue.isSuperseded(player.guildId, ticket, Boolean(interaction));
		if (superseded()) {
			this.logger.debug(`Skipping superseded controller send for guild: ${player.guildId}`);
			if (interaction?.deferred) await interaction.deleteReply().catch(() => null);
			return;
		}
		this.logger.debug(`Sending new controller for guild: ${player.guildId}`);

		try {
			if (!this.canSend(player, version, interaction)) return;
			this.clearDebounceTimer(player.guildId);
			if (!interaction && !player.textChannelId) throw new AppError('invalid_input', `Player has not textChannelId ${player.guildId}`);
			const options = await this.getControllerOptions(player.guildId);

			if (!options) {
				if (interaction) throw new AppError('unavailable', `Controller settings unavailable for guild ${player.guildId}`);
				return;
			}
			if (
				!options.enableController &&
				!interaction &&
				!(player.textChannelId && (await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId)))
			) {
				return;
			}
			if (!this.canSend(player, version, interaction)) return;
			if (superseded()) {
				if (interaction?.deferred) await interaction.deleteReply().catch(() => null);
				return;
			}

			if (interaction && (await this.panelIsElsewhere(player.guildId, interaction.channelId))) {
				await this.replySnapshot(player, interaction, options.volume);
				return;
			}

			const pinnedPanel = interaction ? null : await fetchPinnedPanelMessage(this.deps, player);
			if (pinnedPanel) {
				if (player.controller && player.controller.id !== pinnedPanel.id) await this.removeController(player);
				else this.resetControllerState(player);
			} else {
				await this.removeController(player);
			}
			if (!this.canSend(player, version, interaction)) return;

			const textChannelId = interaction?.channelId ?? player.textChannelId;
			const {
				pinned: pinnedChannel,
				card,
				components,
				files
			} = await buildControllerCardPayload(this.deps, player, {
				volume: player.volume ?? options.volume,
				textChannelId
			});

			let message;
			if (interaction) {
				const payload = {
					components: [components],
					files,
					flags: [MessageFlags.IsComponentsV2],
					allowedMentions: { roles: [], users: [] }
				} as const;
				if (interaction.deferred || interaction.replied) {
					message = await interaction.editReply(payload);
				} else {
					const response = await interaction.reply({
						...payload,
						flags: [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications],
						withResponse: true
					});
					message = response.resource?.message ?? (await interaction.fetchReply());
				}
				player.textChannelId = interaction.channelId;
			} else {
				if (!player.textChannelId) return;
				const textChannel = this.deps.client.channels.cache.get(player.textChannelId);
				if (!textChannel?.isSendable()) return;
				if (pinnedPanel) {
					message = await pinnedPanel.edit({
						components: [components],
						attachments: [],
						files,
						flags: [MessageFlags.IsComponentsV2],
						allowedMentions: { roles: [], users: [] }
					});
				} else {
					message = await textChannel.send({
						components: [components],
						files,
						flags: [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications],
						allowedMentions: { roles: [], users: [] }
					});
					if (pinnedChannel) await guildChannels.setPanelMessage(this.deps.guildService, player.guildId, message.id).catch(() => null);
				}
			}

			const stale = this.destroyedPlayers.has(player) || (this.controllerVersions.get(player) ?? 0) !== version;
			// A newer send already owns the controller slot; drop this message instead of overwriting the newer one.
			if (stale || superseded()) {
				// The newer send edits the same panel message again, so keep it.
				const keepPanel = !stale && message.id === pinnedPanel?.id;
				if (!keepPanel) await (interaction ? interaction.deleteReply() : message.delete()).catch(() => null);
				if (stale) this.canSend(player, version, interaction);
				return;
			}
			player.messageId = message.id;
			player.controller = message;
			this.renderedSignatures.set(message, this.renderSignature(player, components));
			this.cardTrackKeys.set(message, card ? card.trackKey : '');
			if (pinnedChannel && !getCachedNowPlayingCard(this.deps, player)) this.startCardRefresh(player, message.id, Boolean(interaction));
			this.ensureProgressTick(player);
			this.logger.debug(`Created new controller message for guild: ${player.guildId}`);
		} catch (error) {
			this.logger.error(`Failed to send new controller for guild ${player.guildId}:`, error);
			if (interaction) {
				if (interaction.deferred) await interaction.deleteReply().catch(() => null);
				throw error;
			}
		}
	}

	private async panelIsElsewhere(guildId: string, channelId: string): Promise<boolean> {
		const panelChannelId = await guildChannels.getPanelChannel(this.deps.guildService, guildId).catch(() => null);
		return Boolean(panelChannelId) && panelChannelId !== channelId;
	}

	/** 고정 패널이 다른 채널에 있으면 패널은 그대로 두고, 명령어를 쓴 채널에는 지금 상태만 보여줘요. */
	private async replySnapshot(player: CustomPlayer, interaction: ChatInputCommandInteraction, volume: number): Promise<void> {
		const { components } = await buildControllerCardPayload(this.deps, player, {
			volume: player.volume ?? volume,
			textChannelId: interaction.channelId
		});
		const payload = { components: [components], allowedMentions: { roles: [], users: [] } };
		if (interaction.deferred || interaction.replied) await interaction.editReply({ ...payload, flags: [MessageFlags.IsComponentsV2] });
		else await interaction.reply({ ...payload, flags: [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications] });
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		for (const timer of this.filterIndicatorTimers.values()) clearTimeout(timer);
		this.filterIndicatorTimers.clear();
		for (const timer of this.debounceTimers.values()) clearTimeout(timer);
		this.debounceTimers.clear();
		for (const timer of this.progressTicks.values()) clearInterval(timer);
		this.progressTicks.clear();
		this.pendingUpdates.clear();
		await this.sendQueue.drain();
	}

	private isOrphanPlayer(player: CustomPlayer): boolean {
		const live = this.deps.audio?.getPlayer?.(player.guildId);
		return Boolean(live) && live !== player;
	}

	public updateController(player: CustomPlayer): void {
		if (this.stopped) return;
		if (this.isOrphanPlayer(player)) {
			this.logger.warn(`Ignoring controller update from an orphaned player instance (guild ${player.guildId})`);
			return;
		}
		this.clearDebounceTimer(player.guildId);
		this.updateRevisions.set(player.guildId, (this.updateRevisions.get(player.guildId) ?? 0) + 1);
		this.pendingUpdates.set(player.guildId, player);

		const timer = setTimeout(() => {
			this.debounceTimers.delete(player.guildId);
			this.scheduleUpdateDrain(player.guildId);
		}, this.DEBOUNCE_MS);

		this.debounceTimers.set(player.guildId, timer);
	}

	public updateFilterIndicator(player: CustomPlayer): void {
		if (this.stopped || this.isOrphanPlayer(player)) return;
		clearTimeout(this.filterIndicatorTimers.get(player.guildId));
		const timer = setTimeout(() => {
			this.filterIndicatorTimers.delete(player.guildId);
			void this.sendQueue
				.enqueue(player.guildId, 'filter indicator', () => this.updateControllerNow(player))
				.catch((error) => this.logger.warn(`Failed to update filter indicator for guild ${player.guildId}:`, error));
		}, 2_000);
		this.filterIndicatorTimers.set(player.guildId, timer);
	}

	/**
	 * Runs one edit per queue turn with the newest pending state. Updates that arrive meanwhile wait at the back of the
	 * queue behind any sends, so a stream of progress ticks can never starve a new controller.
	 */
	private scheduleUpdateDrain(guildId: string): void {
		if (this.updateDrainQueued.has(guildId)) return;
		this.updateDrainQueued.add(guildId);
		void this.sendQueue
			.enqueue(guildId, 'update', async () => {
				this.updateDrainQueued.delete(guildId);
				const player = this.pendingUpdates.get(guildId);
				if (!player) return;
				this.pendingUpdates.delete(guildId);
				// A queued send renders the newest state anyway.
				if (this.sendQueue.hasQueuedSend(guildId)) return;
				await this.updateControllerNow(player, false, this.updateRevisions.get(guildId) ?? 0);
			})
			.catch((error) => this.logger.error(`Failed to update controller for guild ${guildId}:`, error))
			.finally(() => {
				if (this.pendingUpdates.has(guildId) && !this.debounceTimers.has(guildId)) this.scheduleUpdateDrain(guildId);
			});
	}

	/** Include track identity because card mode puts track info only in the attachment. */
	private renderSignature(player: CustomPlayer, components: { toJSON(): unknown }): string {
		const encoded = nowPlayingTrack(player)?.encoded;
		return `${typeof encoded === 'string' ? normalizeTrackEncoded(encoded) : ''}::${JSON.stringify(components.toJSON())}`;
	}

	private async updateControllerNow(player: CustomPlayer, allowDisabled = false, revision?: number): Promise<void> {
		const message = player.controller;
		const version = this.controllerVersions.get(player) ?? 0;
		if (!message || player.messageId !== message.id || !this.canSend(player, version)) return;
		try {
			const options = await this.getControllerOptions(player.guildId);
			if (!options) return;
			if (
				!options.enableController &&
				!allowDisabled &&
				!(player.textChannelId && (await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId)))
			) {
				return;
			}
			if (!this.canSend(player, version) || player.messageId !== message.id || player.controller?.id !== message.id) return;
			const textChannelId = player.textChannelId;
			const {
				pinned: pinnedChannel,
				card,
				components,
				attachments,
				files
			} = await buildControllerCardPayload(this.deps, player, {
				volume: player.volume ?? options.volume,
				textChannelId,
				message,
				previousTrackKey: this.cardTrackKeys.get(message) ?? ''
			});
			if (revision !== undefined && this.updateRevisions.get(player.guildId) !== revision) return;
			const missingCurrent = pinnedChannel && getCachedNowPlayingCard(this.deps, player) === null;
			const signature = this.renderSignature(player, components);
			if (files.length === 0 && this.renderedSignatures.get(message) === signature) {
				if (missingCurrent) this.startCardRefresh(player, message.id, allowDisabled);
				this.ensureProgressTick(player);
				return;
			}
			if (message.editable) {
				const edited = await message.edit({
					components: [components],
					attachments,
					files,
					flags: [MessageFlags.IsComponentsV2],
					allowedMentions: { roles: [], users: [] }
				});
				if (!this.canSend(player, version) || player.messageId !== message.id) return;
				player.controller = edited;
				this.renderedSignatures.set(edited, signature);
				this.cardTrackKeys.set(edited, card ? card.trackKey : '');
				if (missingCurrent) this.startCardRefresh(player, message.id, allowDisabled);
				this.ensureProgressTick(player);
				this.logger.trace(`Updated controller message for guild: ${player.guildId}`);
			}
		} catch (error) {
			if (thrownCode(error) !== 10008) throw error;
			if (!this.canSend(player, version) || player.messageId !== message.id) return;
			this.logger.debug(`Unknown message error ignored while updating controller for guild ${player.guildId}`);
			if (
				player.textChannelId &&
				(await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId)) &&
				this.canSend(player, version) &&
				player.messageId === message.id
			) {
				player.messageId = null;
				player.controller = null;
				// Already inside the serialized sendChain; calling sendController would deadlock.
				await this.sendControllerNow(player, undefined, version);
			}
		}
	}

	private startCardRefresh(player: CustomPlayer, messageId: string, allowDisabled: boolean): void {
		const stepMs = lavalinkConfig(this.deps).notifier.cardProgressStepMs;
		const trackKey = getNowPlayingCardKey(player, stepMs);
		if (!trackKey) return;
		const previous = this.cardRefreshes.get(player.guildId);
		if (previous?.messageId === messageId && previous.trackKey === trackKey) return;
		const request = { messageId, trackKey };
		this.cardRefreshes.set(player.guildId, request);
		void resolveNowPlayingCard(this.deps, player)
			.then((card) => {
				if (!card) return;
				return this.sendQueue.enqueue(player.guildId, 'card refresh', async () => {
					if (this.cardRefreshes.get(player.guildId) !== request || player.messageId !== messageId) return;
					if (getNowPlayingCardKey(player, stepMs) !== trackKey) return;
					await this.updateControllerNow(player, allowDisabled);
				});
			})
			.catch((error) => this.logger.warn(`Failed to attach controller card for guild ${player.guildId}:`, error))
			.finally(() => {
				if (this.cardRefreshes.get(player.guildId) === request) this.cardRefreshes.delete(player.guildId);
			});
	}

	private clearDebounceTimer(guildId: string): void {
		const timer = this.debounceTimers.get(guildId);
		if (timer) {
			clearTimeout(timer);
			this.debounceTimers.delete(guildId);
		}
	}

	private ensureProgressTick(player: CustomPlayer): void {
		if (this.stopped || this.progressTicks.has(player.guildId)) return;
		if (player.queue.current?.info.isStream === true) return;
		const timer = setInterval(() => {
			if (!player.queue.current || this.destroyedPlayers.has(player) || this.isOrphanPlayer(player)) {
				this.stopProgressTick(player.guildId);
				return;
			}
			if (!player.paused) this.updateController(player);
		}, this.PROGRESS_TICK_MS);
		timer.unref?.();
		this.progressTicks.set(player.guildId, timer);
	}

	private stopProgressTick(guildId: string): void {
		const timer = this.progressTicks.get(guildId);
		if (timer) {
			clearInterval(timer);
			this.progressTicks.delete(guildId);
		}
	}

	public async deleteController(player: CustomPlayer): Promise<void> {
		this.controllerVersions.set(player, (this.controllerVersions.get(player) ?? 0) + 1);
		await this.removeController(player);
	}

	private resetControllerState(player: CustomPlayer): { controllerMessage: Message | null; messageId: string | null } {
		this.clearDebounceTimer(player.guildId);
		this.pendingUpdates.delete(player.guildId);
		this.updateRevisions.set(player.guildId, (this.updateRevisions.get(player.guildId) ?? 0) + 1);
		this.cardRefreshes.delete(player.guildId);
		this.stopProgressTick(player.guildId);

		const controllerMessage = (player.controller as Message | null) ?? null;
		const messageId = player.messageId ?? null;

		// Clear refs before deleting so messageDeleted listener recognizes bot-initiated removal.
		player.messageId = null;
		player.controller = null;
		return { controllerMessage, messageId };
	}

	public async syncPanel(guildId: string, previousChannelId: string | null): Promise<void> {
		if (this.stopped) return;
		await this.sendQueue.enqueue(guildId, 'panel sync', async () => {
			if (this.stopped) return;
			await syncPinnedPanel(this.deps, this.logger, guildId, previousChannelId, (player) => this.sendControllerNow(player));
		});
	}

	private warnUnlessUnknownMessage(player: CustomPlayer, error: unknown): void {
		if (thrownCode(error) === 10008) return;
		this.logger.warn(`Failed to delete controller message for guild ${player.guildId}: ${thrownMessage(error)}`);
	}

	private async removeController(player: CustomPlayer): Promise<void> {
		const { controllerMessage, messageId } = this.resetControllerState(player);

		if (controllerMessage?.deletable) {
			await controllerMessage.delete().catch((error: unknown) => this.warnUnlessUnknownMessage(player, error));
			return;
		}

		if (messageId && player.textChannelId) {
			const channel = this.deps.client.channels.cache.get(player.textChannelId);
			if (channel?.isSendable()) {
				const message = await channel.messages.fetch(messageId).catch(() => null);
				if (message?.deletable) {
					await message.delete().catch((error: unknown) => this.warnUnlessUnknownMessage(player, error));
				}
			}
		}
	}

	public async onTrackStart(player: CustomPlayer): Promise<void> {
		this.logger.debug(`Track started in guild: ${player.guildId}`);

		if (player.textChannelId && player.messageId) {
			if (await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId)) {
				this.updateController(player);
				return;
			}
			const channel = this.deps.client.channels.cache.get(player.textChannelId);
			if (channel?.isSendable() && channel.lastMessageId === player.messageId) {
				this.updateController(player);
				return;
			}
		}

		// Track start must not wait for Discord; the queue posts the controller on its own.
		void this.sendController(player).catch((error) => this.logger.error(`Failed to send controller for guild ${player.guildId}:`, error));
	}

	public onPlayerUpdate(player: CustomPlayer): void {
		this.logger.trace(`Player updated in guild: ${player.guildId}`);

		if (!player.queue.current) {
			if (player.playing) {
				this.logger.debug(`onPlayerUpdate skipped: current is null while playing (guild ${player.guildId}), transition reconcile pending`);
			}
			return;
		}
		this.updateController(player);
	}

	public async onPlayerDestroy(player: CustomPlayer): Promise<void> {
		this.logger.debug(`Player destroyed in guild: ${player.guildId}`);
		this.destroyedPlayers.add(player);
		clearNowPlayingCard(this.deps, player.guildId);
		const panel = player.controller as Message | null;
		if (panel && player.textChannelId && panel.editable && (await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId))) {
			this.controllerVersions.set(player, (this.controllerVersions.get(player) ?? 0) + 1);
			this.resetControllerState(player);
			const idleView = await buildIdlePanelView(this.deps, this.logger, player.guildId);
			void panel
				.edit({ components: [idleView], attachments: [], files: [], flags: [MessageFlags.IsComponentsV2] })
				.catch((error: { code?: number }) => {
					if (error.code !== 10008) this.logger.warn(`Failed to reset panel for guild ${player.guildId}:`, error);
				});
			return;
		}
		await this.deleteController(player);
	}

	private async getControllerOptions(guildId: string): Promise<ControllerOptions | null> {
		try {
			return await this.deps.guildService.getGuild(guildId);
		} catch (error) {
			this.logger.error(`Failed to get controller options for guild ${guildId}:`, error);
			return null;
		}
	}
}
