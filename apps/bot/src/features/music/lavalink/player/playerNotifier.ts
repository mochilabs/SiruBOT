import { ILogObj, Logger } from 'tslog';
import { AppError } from '../../../../lib/appError.ts';
import { ownedGuildChannel } from '../../../../lib/guildChannelChecks.ts';
import { notice } from '../../../../lib/notice.ts';
import { commandCode } from '../../../../lib/commandMention.ts';
import type { Stoppable } from '../../../../lib/lifecycle.ts';
import { MessageFlags, PermissionFlagsBits, type ButtonInteraction, type ChatInputCommandInteraction, type Message } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { Guild } from '@sirubot/prisma';

import { KeyedTimers } from '../../../../lib/keyedTimers.ts';
import { currentChapterIndex } from './chapters.ts';
import { CustomPlayer } from './customPlayer.ts';
import { isTooOldToEdit, isWorthReplacing, OLD_MESSAGE_AUTO_EDIT_GAP_MS } from './messageAge.ts';
import { nowPlayingTrack } from './nowPlaying.ts';
import { buildControllerView } from './controllerPayload.ts';
import { ControllerSendQueue } from './controllerSendQueue.ts';
import { hasListeners } from './listeners.ts';
import { AutoEditBudget, planEdit, PROGRESS_STALE_MS, processEditRate, ScreenEditAllowance, withoutClock, type EditReason } from './panelEditPlan.ts';
import { PanelLyrics } from './panelLyrics.ts';
import { buildIdlePanelView, fetchPinnedPanelMessage, isPinnedPanelChannel, syncPinnedPanel } from './pinnedPanelSync.ts';
import { lavalinkConfig, type LavalinkDeps } from '../deps.ts';
import { isTtsClip } from '../requester.ts';
import { deletePanelNoticeLater, scheduleMessageDelete } from '../panelNotice.ts';
import { normalizeTrackEncoded } from '../trackEncoded.ts';
import { thrownCode, thrownMessage, thrownStatus } from '../../../../lib/thrownError.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';

/** 다른 채널에 올린 지금 상태 카드는 갱신되지 않아서 이만큼 뒤에 지워요. */
export const SNAPSHOT_LIFETIME_MS = 2 * 60_000;
/** 예상한 위치와 이만큼 다르면 누군가 시간을 옮긴 것으로 봐요. */
const SEEK_JUMP_MS = 2_000;
/** 타이머가 조금 일찍 울려 앞 가사를 그리지 않게 더 기다려요. */
const CUE_TIMER_GUARD_MS = 20;

/** 플레이어를 새 답장으로 부르는 명령이나 버튼이에요. */
export type PlayerScreenInteraction = ChatInputCommandInteraction | ButtonInteraction;

type ControllerOptions = Pick<Guild, 'enableController' | 'volume' | 'panelChannelId' | 'panelLyrics'>;

interface EditIntent {
	/** 가사나 진행 시간만 바꾸는 수정이라 버려도 돼요. */
	automatic: boolean;
	/** 화면이 같아도 보내요. */
	force: boolean;
}

interface PendingEdit extends EditIntent {
	player: CustomPlayer;
}

interface DrawnState {
	key: string;
	positionMs: number;
	at: number;
}

interface RenderedView {
	components: Awaited<ReturnType<typeof buildControllerView>>;
	pinned: boolean;
	cue: number | null;
	state: DrawnState | null;
}

/** 플레이어 메시지에 마지막으로 그린 것과 그 시각이에요. */
interface ScreenRecord {
	renderedAt: number;
	editedAt: number;
	buttonAt: number;
	allowance: ScreenEditAllowance;
	/** 마지막으로 그린 가사 묶음. 몫이 없어 건너뛴 묶음도 여기에 적어요. */
	cue: number | null;
	state: DrawnState | null;
}

const SEND_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
const FORBIDDEN_CODES = new Set<unknown>([50001, 50013]);

const isForbidden = (error: unknown) => thrownStatus(error) === 403 || FORBIDDEN_CODES.has(thrownCode(error));

/** 곡이나 상태가 바뀌었는지 비교하는 값이에요. 진행 시간은 넣지 않아요. */
function stateKey(player: CustomPlayer): string {
	const track = nowPlayingTrack(player);
	const { paused, volume, repeatMode, filterState } = player;
	return JSON.stringify([track?.info.identifier, paused, volume, repeatMode, player.queue.tracks.length, filterState, currentChapterIndex(player)]);
}

export class PlayerNotifier implements Stoppable {
	public readonly name = '플레이어 컨트롤러 갱신';
	private stopped = false;
	private logger: Logger<ILogObj>;
	private readonly sendQueue: ControllerSendQueue;
	/** 서버마다 예약은 하나만 둬요. 부탁이 겹치면 더 빠른 시각으로 합쳐요. */
	private readonly scheduledEdits = new Map<string, { at: number; timer: NodeJS.Timeout }>();
	private readonly pendingUpdates = new Map<string, PendingEdit>();
	private readonly updateDrainQueued = new Set<string>();
	private readonly renderedSignatures = new WeakMap<Message, string>();
	private readonly filterIndicatorTimers = new Map<string, NodeJS.Timeout>();
	private readonly progressTicks = new Map<string, NodeJS.Timeout>();
	private readonly controllerVersions = new WeakMap<CustomPlayer, number>();
	private readonly screens = new WeakMap<CustomPlayer, ScreenRecord>();
	private readonly destroyedPlayers = new WeakSet<CustomPlayer>();
	/** 새 메시지를 보낼 수 없어 계속 고쳐 써야 하는 옛 패널의 ID예요. 고칠 때마다 또 보내 보지 않아요. */
	private readonly unreplaceable = new Map<string, string>();
	private readonly lyricTimers = new KeyedTimers('고정 패널 가사 넘기기');
	/** 환경 변수로 꺼 두면 null이고, 가사와 관련된 일은 아무것도 하지 않아요. */
	private readonly panelLyrics: PanelLyrics | null;
	private autoEditBudget: AutoEditBudget | null = null;

	private get DEBOUNCE_MS(): number {
		return lavalinkConfig(this.deps).notifier.debounceMs;
	}
	private get PROGRESS_TICK_MS(): number {
		return lavalinkConfig(this.deps).notifier.progressTickMs;
	}

	constructor(private readonly deps: LavalinkDeps) {
		this.logger = deps.logger.getSubLogger({ name: 'playerNotifier' });
		this.sendQueue = new ControllerSendQueue(this.logger, () => lavalinkConfig(this.deps).notifier.operationTimeoutMs);
		this.panelLyrics = lavalinkConfig(deps).notifier.panelLyrics
			? new PanelLyrics({
					logger: this.logger,
					search: (track, options) => this.deps.dataApi.searchLyricsForTrack(track, options),
					onReady: (player) => this.updateSoon(player),
					onMissing: (player) => {
						if (player.cardLyrics) this.updateSoon(player);
					}
				})
			: null;
	}

	public sendController(player: CustomPlayer, interaction?: PlayerScreenInteraction): Promise<void> {
		if (this.stopped) return Promise.resolve();
		const version = this.controllerVersions.get(player) ?? 0;
		return this.sendQueue.enqueueSend(player.guildId, Boolean(interaction), (ticket) =>
			this.sendControllerNow(player, interaction, version, ticket)
		);
	}

	private canSend(player: CustomPlayer, version: number, interaction?: PlayerScreenInteraction): boolean {
		if (!this.stopped && !this.destroyedPlayers.has(player) && (this.controllerVersions.get(player) ?? 0) === version) return true;
		if (interaction) {
			throw new AppError('conflict', `${emoji('info')} 재생 상태가 바뀌었어요. ${commandCode('nowplaying', '으로/로')} 다시 확인해 주세요.`, {
				ephemeral: true
			});
		}
		return false;
	}

	private async sendControllerNow(
		player: CustomPlayer,
		interaction?: PlayerScreenInteraction,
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
			this.clearScheduledEdit(player.guildId);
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

			if (
				interaction &&
				((await this.panelIsElsewhere(player.guildId, interaction.channelId)) ||
					(await isPinnedPanelChannel(this.deps, player.guildId, interaction.channelId)))
			) {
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

			const view = await this.render(player, options, interaction?.channelId ?? player.textChannelId);
			const { components } = view;

			let message;
			/** 새 메시지로 바꾼 뒤 지울 옛 패널이에요. */
			let replaced: Message | null = null;
			if (interaction) {
				const payload = {
					components: [components],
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
				const sendNew = () =>
					textChannel.send({
						components: [components],
						flags: [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications],
						allowedMentions: { roles: [], users: [] }
					});
				if (pinnedPanel && isWorthReplacing(pinnedPanel) && this.unreplaceable.get(player.guildId) !== pinnedPanel.id) {
					message = await sendNew().catch((error: unknown) => {
						this.logger.warn(`Failed to replace the old panel in guild ${player.guildId}, editing it instead: ${thrownMessage(error)}`);
						this.unreplaceable.set(player.guildId, pinnedPanel.id);
						return null;
					});
					if (message) replaced = pinnedPanel;
				}
				if (message) {
					// 아래에서 낡은 화면인지 확인한 뒤에 옛 패널과 바꿔요.
				} else if (pinnedPanel) {
					this.screenOf(player).editedAt = Date.now();
					this.screenOf(player).allowance.take(Date.now());
					message = await pinnedPanel.edit({
						components: [components],
						attachments: [],
						flags: [MessageFlags.IsComponentsV2],
						allowedMentions: { roles: [], users: [] }
					});
				} else {
					message = await sendNew();
					if (await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId))
						await guildChannels.setPanelMessage(this.deps.guildService, player.guildId, message.id).catch(() => null);
				}
			}

			const stale = this.destroyedPlayers.has(player) || (this.controllerVersions.get(player) ?? 0) !== version;
			// A newer send already owns the controller slot; drop this message instead of overwriting the newer one.
			if (stale || superseded()) {
				// The newer send edits the same panel message again, so keep it.
				const keepPanel = !stale && message.id === pinnedPanel?.id;
				if (!keepPanel) await (interaction ? interaction.deleteReply() : message.delete()).catch(() => null);
				// 그사이 재생이 끝났으면 옛 패널에 지난 곡이 남아 있어요. 지우면 쉬는 화면이 새로 올라와요.
				if (stale && replaced) await replaced.delete().catch(() => null);
				if (stale) this.canSend(player, version, interaction);
				return;
			}
			player.messageId = message.id;
			player.controller = message;
			this.renderedSignatures.set(message, this.renderSignature(player, components));
			this.recordDrawn(player, view, Date.now());
			this.ensureProgressTick(player);
			if (replaced) {
				// 옛 패널을 먼저 지우면, 지워진 패널을 되살리는 리스너가 하나를 더 올려요.
				await guildChannels.setPanelMessage(this.deps.guildService, player.guildId, message.id).catch(() => null);
				this.unreplaceable.delete(player.guildId);
				await replaced.delete().catch((error: unknown) => this.warnUnlessUnknownMessage(player, error));
			}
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
	private async replySnapshot(player: CustomPlayer, interaction: PlayerScreenInteraction, volume: number): Promise<void> {
		const components = await buildControllerView(this.deps, player, player.volume ?? volume, interaction.channelId);
		const payload = { components: [components], allowedMentions: { roles: [], users: [] } };
		if (interaction.deferred || interaction.replied) await interaction.editReply({ ...payload, flags: [MessageFlags.IsComponentsV2] });
		else await interaction.reply({ ...payload, flags: [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications] });
		await this.expireSnapshot(player.guildId, interaction);
	}

	private async expireSnapshot(guildId: string, interaction: PlayerScreenInteraction): Promise<void> {
		const scheduler = this.deps.guildJobScheduler;
		if (!scheduler) return;
		try {
			const reply = await interaction.fetchReply();
			if (!reply.flags.has(MessageFlags.Ephemeral)) await scheduleMessageDelete(scheduler, guildId, reply, SNAPSHOT_LIFETIME_MS);
		} catch (error) {
			this.logger.warn(`Failed to schedule the snapshot cleanup in guild ${guildId}: ${thrownMessage(error)}`);
		}
	}

	/** 알림을 보내던 채널이 지워졌으면 고정 패널이나 음성 채널 채팅으로 옮겨요. */
	public async relocate(player: CustomPlayer, deletedChannelId: string): Promise<void> {
		const { guildId, textChannelId } = player;
		if (this.stopped || !textChannelId) return;
		const current = this.deps.client.channels.cache.get(textChannelId);
		if (textChannelId !== deletedChannelId && !(current?.isThread() && current.parentId === deletedChannelId)) return;

		const panelChannelId = await guildChannels.getPanelChannel(this.deps.guildService, guildId).catch(() => null);
		const target = [panelChannelId, player.voiceChannelId]
			.flatMap((id) => (id && id !== deletedChannelId ? (ownedGuildChannel(this.deps.client, guildId, id) ?? []) : []))
			.find((channel) => {
				const me = channel.guild.members.me;
				return channel.isSendable() && me !== null && channel.permissionsFor(me).has(SEND_PERMISSIONS);
			});
		if (!target?.isSendable()) return;

		this.controllerVersions.set(player, (this.controllerVersions.get(player) ?? 0) + 1);
		this.resetControllerState(player);
		player.textChannelId = target.id;

		const track = player.queue.current;
		if (!track || isTtsClip(track)) return;
		try {
			const sent = await target.send({
				components: [notice(`${emoji('info')} 재생 알림을 보내던 채널이 지워져서 이제 여기에 알려 드려요.`)],
				flags: [MessageFlags.IsComponentsV2]
			});
			await deletePanelNoticeLater(this.deps.guildService, guildId, sent, this.deps.guildJobScheduler);
		} catch (error) {
			this.logger.warn(`Failed to announce the new channel in guild ${guildId}: ${thrownMessage(error)}`);
		}
		await this.sendController(player);
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		for (const timer of this.filterIndicatorTimers.values()) clearTimeout(timer);
		this.filterIndicatorTimers.clear();
		for (const { timer } of this.scheduledEdits.values()) clearTimeout(timer);
		this.scheduledEdits.clear();
		for (const timer of this.progressTicks.values()) clearInterval(timer);
		this.progressTicks.clear();
		this.pendingUpdates.clear();
		await Promise.all([this.lyricTimers.stop(), this.panelLyrics?.stop()]);
		await this.sendQueue.drain();
	}

	/** 환경 변수로 실시간 가사를 꺼 두면 false예요. */
	public get canShowLyrics(): boolean {
		return this.panelLyrics !== null;
	}

	/** 이 채널의 고정 패널이 실시간 가사를 보여주는지. 같은 채널에서 가사를 또 흘려보내면 수정 제한을 나눠 써요. */
	public async showsLyricsIn(guildId: string, channelId: string): Promise<boolean> {
		if (!this.panelLyrics) return false;
		const player = this.deps.audio?.getPlayer?.(guildId) as CustomPlayer | undefined;
		if (player?.cardLyrics && player.textChannelId === channelId) return true;
		const guild = await this.getControllerOptions(guildId);
		return Boolean(guild?.panelLyrics) && guild?.panelChannelId === channelId;
	}

	private screenOf(player: CustomPlayer): ScreenRecord {
		let screen = this.screens.get(player);
		if (!screen) {
			screen = { renderedAt: 0, editedAt: 0, buttonAt: 0, allowance: new ScreenEditAllowance(), cue: null, state: null };
			this.screens.set(player, screen);
		}
		return screen;
	}

	private recordDrawn(player: CustomPlayer, view: RenderedView, renderedAt?: number): void {
		const screen = this.screenOf(player);
		screen.cue = view.cue;
		screen.state = view.state;
		if (renderedAt !== undefined) screen.renderedAt = renderedAt;
		this.armLyrics(player);
	}

	private async render(player: CustomPlayer, options: ControllerOptions, channelId: string | null, edit?: EditIntent): Promise<RenderedView> {
		const pinned = channelId !== null && channelId === options.panelChannelId;
		const lyrics = (pinned ? options.panelLyrics : player.cardLyrics) ? this.panelLyrics : null;
		if (lyrics) lyrics.sync(player);
		else this.panelLyrics?.drop(player.guildId);

		let cue: number | null = null;
		let state: DrawnState | null = null;
		const components = await buildControllerView(this.deps, player, player.volume ?? options.volume, channelId, () => {
			// 지금 그리는 화면에 기다리던 부탁이 모두 담겨요.
			if (edit) this.absorbPending(player, edit);
			if (this.panelLyrics) state = { key: stateKey(player), positionMs: player.position, at: Date.now() };
			if (!lyrics) return null;
			const slot = lyrics.slot(player);
			const frame = typeof slot === 'string' ? null : slot;
			cue = frame?.cue ?? null;
			return pinned ? frame : slot;
		});
		return { components, pinned, cue, state };
	}

	private absorbPending(player: CustomPlayer, edit: EditIntent): void {
		const pending = this.pendingUpdates.get(player.guildId);
		if (pending?.player !== player) return;
		edit.automatic &&= pending.automatic;
		edit.force ||= pending.force;
		this.pendingUpdates.delete(player.guildId);
		this.clearScheduledEdit(player.guildId);
	}

	/** 5초 갱신으로만 알 수 있는 변화예요. 명령어나 웹의 일시정지, 볼륨, 시간 이동과 챕터 넘어감. */
	private stateChanged(player: CustomPlayer): boolean {
		const drawn = this.screens.get(player)?.state;
		if (!drawn) return false;
		if (drawn.key !== stateKey(player)) return true;
		const expected = drawn.positionMs + (player.paused ? 0 : Date.now() - drawn.at);
		return Math.abs(player.position - expected) > SEEK_JUMP_MS;
	}

	/** 다음 가사까지 한 번짜리 타이머를 걸어요. 5초 갱신마다 다시 맞춰서 시계가 어긋나도 바로잡혀요. */
	private armLyrics(player: CustomPlayer): void {
		if (!this.panelLyrics || this.stopped || this.isOrphanPlayer(player)) return;
		const wait = this.panelLyrics.nextCueInMs(player, this.screenOf(player).cue);
		if (wait === null) this.lyricTimers.clear(player.guildId);
		else this.lyricTimers.set(player.guildId, () => this.onCue(player), wait + CUE_TIMER_GUARD_MS);
	}

	private onCue(player: CustomPlayer): void {
		if (player.paused || !player.controller || this.destroyedPlayers.has(player) || this.isOrphanPlayer(player)) return;
		if (!hasListeners(this.deps.client, player)) return;
		const cue = this.panelLyrics?.frame(player)?.cue ?? null;
		if (cue === null || cue === this.screenOf(player).cue) this.armLyrics(player);
		else this.requestEdit(player, 'lyric');
	}

	/** 고정 패널의 가사와 시간 수정만 걸러요. 듣는 사람이 없거나 이 프로세스의 몫을 다 썼으면 쉬어요. */
	private mayEditAutomatically(player: CustomPlayer): boolean {
		if (!this.panelLyrics) return true;
		if (!hasListeners(this.deps.client, player)) return false;
		this.autoEditBudget ??= new AutoEditBudget(processEditRate(this.deps.shardInfo));
		return this.autoEditBudget.tryTake();
	}

	private isOrphanPlayer(player: CustomPlayer): boolean {
		const live = this.deps.audio?.getPlayer?.(player.guildId);
		return Boolean(live) && live !== player;
	}

	/** 고정 패널이 아닌 곳에서 여는, 재생 중인 곡이 없을 때의 화면이에요. */
	public idleView(guildId: string) {
		return buildIdlePanelView(this.deps, this.logger, guildId, { pinned: false });
	}

	public updateController(player: CustomPlayer): void {
		this.requestEdit(player, 'state');
	}

	/** 급하지 않은 변화를 쌓아 두었다가 다음 수정에 함께 실어요. */
	public updateSoon(player: CustomPlayer): void {
		this.requestEdit(player, 'background');
	}

	private requestEdit(player: CustomPlayer, reason: EditReason): void {
		if (this.stopped) return;
		const { guildId } = player;
		if (this.isOrphanPlayer(player)) {
			this.logger.warn(`Ignoring controller update from an orphaned player instance (guild ${guildId})`);
			return;
		}
		const screen = this.screenOf(player);
		const now = Date.now();
		const at = planEdit({
			reason,
			now,
			// 새로 보낸 메시지도 시간은 최신이지만, 수정 제한과는 따로 세요.
			lastEditAt: reason === 'progress' ? screen.renderedAt : screen.editedAt,
			lastButtonAt: screen.buttonAt,
			allowedAt: screen.allowance.nextAt(now, reason === 'lyric' || reason === 'progress'),
			nextCueInMs: this.panelLyrics?.nextCueInMs(player, screen.cue) ?? null,
			debounceMs: this.DEBOUNCE_MS
		});
		if (at === null) return;

		const pending = this.pendingUpdates.get(guildId);
		this.pendingUpdates.set(guildId, {
			player,
			automatic: (reason === 'lyric' || reason === 'progress') && (pending?.automatic ?? true),
			force: reason === 'button' || (pending?.force ?? false)
		});

		const scheduled = this.scheduledEdits.get(guildId);
		if (scheduled && scheduled.at <= at) return;
		this.clearScheduledEdit(guildId);
		const timer = setTimeout(() => {
			this.scheduledEdits.delete(guildId);
			this.scheduleUpdateDrain(guildId);
		}, at - now);
		this.scheduledEdits.set(guildId, { at, timer });
	}

	/**
	 * 버튼을 누른 플레이어를 바로 다시 그려요. 메뉴에서 고른 표시를 지워야 해서 화면이 같아도 고쳐요.
	 * 방금 버튼으로 고쳤으면 잠깐 모아서 한 번만 고쳐요.
	 */
	public redraw(player: CustomPlayer, message: Message): Promise<void> {
		if (this.stopped || this.isOrphanPlayer(player)) return Promise.resolve();
		// 봇이 다시 켜진 뒤에는 메시지 ID만 남아 있어요.
		player.controller ??= message;
		const screen = this.screenOf(player);
		const now = Date.now();
		const allowedAt = screen.allowance.nextAt(now, false);
		if (planEdit({ reason: 'button', now, lastEditAt: screen.editedAt, lastButtonAt: screen.buttonAt, allowedAt, nextCueInMs: null })! > now) {
			this.requestEdit(player, 'button');
			return Promise.resolve();
		}
		screen.buttonAt = now;
		return this.sendQueue.enqueue(player.guildId, 'redraw', () => this.updateControllerNow(player, { automatic: false, force: true }));
	}

	public updateFilterIndicator(player: CustomPlayer): void {
		if (this.stopped || this.destroyedPlayers.has(player) || this.isOrphanPlayer(player)) return;
		clearTimeout(this.filterIndicatorTimers.get(player.guildId));
		const timer = setTimeout(() => {
			this.filterIndicatorTimers.delete(player.guildId);
			if (this.stopped || this.destroyedPlayers.has(player) || this.isOrphanPlayer(player)) return;
			this.updateController(player);
		}, 2_000);
		timer.unref?.();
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
				const pending = this.pendingUpdates.get(guildId);
				if (!pending) return;
				this.pendingUpdates.delete(guildId);
				// A queued send renders the newest state anyway.
				if (this.sendQueue.hasQueuedSend(guildId)) return;
				await this.updateControllerNow(pending.player, { automatic: pending.automatic, force: pending.force });
			})
			.catch((error) => this.logger.error(`Failed to update controller for guild ${guildId}:`, error))
			.finally(() => {
				if (this.pendingUpdates.has(guildId) && !this.scheduledEdits.has(guildId)) this.scheduleUpdateDrain(guildId);
			});
	}

	private renderSignature(player: CustomPlayer, components: { toJSON(): unknown }): string {
		const encoded = nowPlayingTrack(player)?.encoded;
		return `${typeof encoded === 'string' ? normalizeTrackEncoded(encoded) : ''}::${JSON.stringify(components.toJSON())}`;
	}

	/** 진행 시간 말고는 달라진 게 없고 방금 고친 화면이에요. 시간을 옮겼으면 false예요. */
	private onlyClockMoved(player: CustomPlayer, message: Message, signature: string): boolean {
		const { state, renderedAt } = this.screenOf(player);
		const drawn = this.renderedSignatures.get(message);
		if (!state || !drawn || Date.now() - renderedAt >= PROGRESS_STALE_MS || this.stateChanged(player)) return false;
		return withoutClock(drawn) === withoutClock(signature);
	}

	private async updateControllerNow(player: CustomPlayer, edit: EditIntent): Promise<void> {
		const message = player.controller;
		const version = this.controllerVersions.get(player) ?? 0;
		if (!message || player.messageId !== message.id || !this.canSend(player, version)) return;
		try {
			const options = await this.getControllerOptions(player.guildId);
			if (!options) return;
			const pinned = player.textChannelId !== null && (await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId));
			if (!edit.force && !options.enableController && !player.cardLyrics && !pinned) return;
			if (!this.canSend(player, version) || player.messageId !== message.id || player.controller?.id !== message.id) return;
			const old = isTooOldToEdit(message);
			const replaceable = this.unreplaceable.get(player.guildId) !== message.id;
			if (old && replaceable && (pinned || (options.enableController && this.isLastMessage(player)))) {
				// 이미 이 서버의 줄 안이라 sendController를 부르면 서로 기다려요.
				await this.sendControllerNow(player, undefined, version);
				return;
			}
			const view = await this.render(player, options, player.textChannelId, edit);
			const { components } = view;
			if (!this.canSend(player, version) || player.messageId !== message.id) return;
			const signature = this.renderSignature(player, components);
			if (!edit.force && (this.renderedSignatures.get(message) === signature || this.onlyClockMoved(player, message, signature))) {
				this.recordDrawn(player, view);
				this.ensureProgressTick(player);
				return;
			}
			if (message.editable) {
				const tooSoon = old && Date.now() - this.screenOf(player).editedAt < OLD_MESSAGE_AUTO_EDIT_GAP_MS;
				if (edit.automatic && (tooSoon || ((view.pinned || player.cardLyrics) && !this.mayEditAutomatically(player)))) {
					// 몫이 없어 건너뛴 묶음을 바로 다시 부탁하면 끝없이 돌아요.
					if (hasListeners(this.deps.client, player)) this.screenOf(player).cue = view.cue;
					this.armLyrics(player);
					return;
				}
				const startedAt = Date.now();
				const screen = this.screenOf(player);
				screen.editedAt = startedAt;
				screen.allowance.take(startedAt);
				if (edit.force) screen.buttonAt = startedAt;
				// 보내는 동안 온 5초 갱신이 같은 화면을 또 고치지 않게 먼저 적어요.
				this.recordDrawn(player, view, startedAt);
				const edited = await message.edit({
					components: [components],
					attachments: [],
					flags: [MessageFlags.IsComponentsV2],
					allowedMentions: { roles: [], users: [] }
				});
				this.panelLyrics?.onEdited(player, Date.now() - startedAt);
				if (!this.canSend(player, version) || player.messageId !== message.id) return;
				player.controller = edited;
				this.renderedSignatures.set(edited, signature);
				this.ensureProgressTick(player);
				this.logger.trace(`Updated controller message for guild: ${player.guildId}`);
			}
		} catch (error) {
			if (thrownCode(error) !== 10008) {
				this.panelLyrics?.onEditFailed(player, isForbidden(error));
				throw error;
			}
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

	/** 대화 사이에 낀 카드는 새로 보내면 자리가 아래로 튀어서 그대로 둬요. */
	private isLastMessage(player: CustomPlayer): boolean {
		const channel = player.textChannelId ? this.deps.client.channels.cache.get(player.textChannelId) : undefined;
		return channel?.isSendable() === true && channel.lastMessageId === player.messageId;
	}

	private clearScheduledEdit(guildId: string): void {
		clearTimeout(this.scheduledEdits.get(guildId)?.timer);
		this.scheduledEdits.delete(guildId);
	}

	private ensureProgressTick(player: CustomPlayer): void {
		if (this.stopped || this.progressTicks.has(player.guildId)) return;
		if (player.queue.current?.info.isStream === true) return;
		const timer = setInterval(() => {
			if (!player.queue.current || this.destroyedPlayers.has(player) || this.isOrphanPlayer(player)) {
				this.stopProgressTick(player.guildId);
				return;
			}
			if (!player.paused) this.requestEdit(player, 'progress');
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

	/** 일반 플레이어는 지우고, 고정 패널은 그 자리에서 쉬는 화면으로 바꿔요. */
	public async deleteController(player: CustomPlayer): Promise<void> {
		const panel = player.controller;
		const pinned =
			panel?.editable === true &&
			Boolean(player.textChannelId) &&
			(await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId as string));
		this.controllerVersions.set(player, (this.controllerVersions.get(player) ?? 0) + 1);
		if (!this.isOrphanPlayer(player)) this.panelLyrics?.drop(player.guildId);
		if (!panel || !pinned) {
			await this.removeController(player);
			return;
		}
		this.resetControllerState(player);
		// 이미 나가고 있는 수정이 쉬는 화면을 덮지 않게 같은 줄에 세워요.
		void this.sendQueue
			.enqueue(player.guildId, 'idle panel', async () => {
				// 그 사이 새 플레이어가 곡을 틀었으면 패널은 이미 그 플레이어의 것이에요. 낭독은 패널을 그리지 않아요.
				const next = this.isOrphanPlayer(player) ? this.deps.audio.getPlayer(player.guildId)?.queue.current : null;
				if (next && !isTtsClip(next)) return;
				const idleView = await buildIdlePanelView(this.deps, this.logger, player.guildId);
				await panel.edit({ components: [idleView], attachments: [], files: [], flags: [MessageFlags.IsComponentsV2] });
			})
			.catch((error: unknown) => {
				if (thrownCode(error) !== 10008) this.logger.warn(`Failed to reset panel for guild ${player.guildId}:`, error);
			});
	}

	private resetControllerState(player: CustomPlayer): { controllerMessage: Message | null; messageId: string | null } {
		this.clearScheduledEdit(player.guildId);
		clearTimeout(this.filterIndicatorTimers.get(player.guildId));
		this.filterIndicatorTimers.delete(player.guildId);
		this.pendingUpdates.delete(player.guildId);
		this.stopProgressTick(player.guildId);
		this.lyricTimers.clear(player.guildId);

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

		if (player.textChannelId && player.messageId && !(player.controller && isWorthReplacing(player.controller))) {
			if (this.isLastMessage(player) || (await isPinnedPanelChannel(this.deps, player.guildId, player.textChannelId))) {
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
		this.requestEdit(player, this.stateChanged(player) ? 'state' : 'progress');
		this.armLyrics(player);
	}

	public async onPlayerDestroy(player: CustomPlayer): Promise<void> {
		this.logger.debug(`Player destroyed in guild: ${player.guildId}`);
		this.destroyedPlayers.add(player);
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
