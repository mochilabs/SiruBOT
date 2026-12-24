import { container } from '@sapphire/framework';
import { emoji, versionInfo } from '@sirubot/utils';
import {
	AttachmentBuilder,
	MessageFlags,
	Status,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type ContainerBuilder,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { deleteVoiceOptions, TtsError, ttsErrorMessage } from '../../features/tts/index.ts';
import { AppError } from '../../lib/appError.ts';
import { confirmInFollowUp } from '../../lib/confirmation.ts';
import { notice } from '../../lib/notice.ts';
import { assertBotOwner } from '../../lib/owners.ts';
import { reloadStores } from '../../lib/reloadStores.ts';
import type { AppEmojiManager } from '../../services/appEmojiManager.ts';
import type { WrappedPeriod, WrappedScope } from '../customIds.ts';
import {
	appEmojiListView,
	appEmojiView,
	cloneVoicesView,
	developerFailureView,
	developerMenuView,
	developerResultView,
	emojiReuploadConfirmView,
	emojiUploadingView,
	emojiUploadResultView,
	reloadResultView,
	wrappedPickerView,
	type DeveloperNode,
	type DeveloperShard
} from '../views/developer.ts';

/** `deferReply({ Ephemeral })`나 `deferUpdate`를 마친 상호작용이에요. */
export type DeveloperSurface = ChatInputCommandInteraction | ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

const show = (surface: DeveloperSurface, view: ContainerBuilder) =>
	surface.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });

function failureReason(error: unknown): string {
	if (error instanceof AppError) return error.userMessage;
	if (error instanceof TtsError) return ttsErrorMessage(error);
	return error instanceof Error ? error.message : String(error);
}

/** 모든 개발자 화면이 지나는 문이에요. 소유자가 아니면 `task`를 시작하지 않고 던져요. */
async function asOwner(surface: DeveloperSurface, task: () => Promise<unknown>): Promise<void> {
	assertBotOwner(surface);
	try {
		await task();
	} catch (error) {
		const expected = error instanceof AppError || error instanceof TtsError;
		if (expected) container.logger.warn(`[developer] ${error.message}`);
		else container.logger.error('[developer] 작업 실패:', error);
		// 오래 걸린 작업은 15분이 지나 화면을 더 못 바꿀 수 있어요.
		await show(surface, developerFailureView(failureReason(error))).catch((failure: unknown) =>
			container.logger.warn(`[developer] 실패 화면을 보여주지 못했어요: ${failure}`)
		);
	}
}

function nodeStatus(): DeveloperNode[] {
	return [...(container.audio?.nodeManager.nodes.values() ?? [])].map((node) => ({
		id: node.id,
		address: `${node.options.host}:${node.options.port}`,
		connected: node.connected,
		stats: node.stats
			? {
					players: node.stats.players ?? 0,
					playing: node.stats.playingPlayers ?? 0,
					cpu: node.stats.cpu?.lavalinkLoad ?? 0,
					memoryUsed: node.stats.memory?.used ?? 0,
					memoryTotal: node.stats.memory?.reservable ?? 0,
					uptimeMs: node.stats.uptime ?? 0
				}
			: null
	}));
}

function shardStatus(): DeveloperShard[] {
	const { client } = container;
	return [...client.ws.shards.values()].map((shard) => ({
		id: shard.id,
		state: shard.status === Status.Ready ? 'ready' : shard.status === Status.Disconnected ? 'disconnected' : 'connecting',
		guilds: client.guilds.cache.filter((guild) => guild.shardId === shard.id).size,
		ping: Math.round(shard.ping)
	}));
}

async function countEmojis(): Promise<number | null> {
	try {
		return (await container.appEmojiManager?.list())?.length ?? null;
	} catch (error) {
		container.logger.warn(`[developer] 앱 이모지 수를 읽지 못했어요: ${error}`);
		return null;
	}
}

/** 노드와 샤드 상태는 열 때마다 새로 읽어요. */
export function openDeveloperMenu(surface: DeveloperSurface): Promise<void> {
	return asOwner(surface, async () => {
		const emojis = await countEmojis();
		await show(
			surface,
			developerMenuView({
				version: versionInfo.getVersion(),
				commands: container.stores.get('commands').size,
				emojis,
				nodes: nodeStatus(),
				shards: shardStatus(),
				shardCount: container.client.options.shardCount ?? 1,
				managed: container.shardClient !== undefined,
				players: container.audio?.players.size ?? 0,
				heapUsed: process.memoryUsage().heapUsed,
				voicesEnabled: container.ttsService?.isEnabled() ?? false
			})
		);
	});
}

export function reloadPieces(surface: DeveloperSurface): Promise<void> {
	return asOwner(surface, async () => {
		const results = await reloadStores(container.stores.values(), (storeName, pieceName, error) =>
			container.logger.error(`[developer] ${storeName}/${pieceName} 다시 불러오기 실패:`, error)
		);
		await show(surface, reloadResultView(results));
	});
}

function emojiManager(): AppEmojiManager {
	const manager = container.appEmojiManager;
	if (!manager) throw new AppError('unavailable', '이모지 관리 기능이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.');
	return manager;
}

export function openAppEmojis(surface: DeveloperSurface): Promise<void> {
	return asOwner(surface, async () => {
		const manager = emojiManager();
		const emojis = await manager.list();
		await show(surface, appEmojiView(emojis.length, await manager.countMissing(emojis.map(({ name }) => name))));
	});
}

export function openAppEmojiList(surface: DeveloperSurface, page: number): Promise<void> {
	return asOwner(surface, async () => show(surface, appEmojiListView(await emojiManager().list(), page)));
}

export function openEmojiReuploadConfirm(surface: DeveloperSurface): Promise<void> {
	return asOwner(surface, () => show(surface, emojiReuploadConfirmView()));
}

export function uploadEmojis(surface: DeveloperSurface, kind: 'sync' | 'reupload'): Promise<void> {
	return asOwner(surface, async () => {
		const manager = emojiManager();
		await show(surface, emojiUploadingView());
		const result = kind === 'sync' ? await manager.sync(true) : await manager.forceReupload();
		if (!result) throw new AppError('unavailable', '디스코드에서 앱 이모지를 읽지 못했어요. 잠시 후 다시 시도해 주세요.');
		await show(surface, emojiUploadResultView(kind, result));
	});
}

export function openWrappedPicker(surface: DeveloperSurface, period: WrappedPeriod, scope: WrappedScope): Promise<void> {
	return asOwner(surface, () => show(surface, wrappedPickerView(period, scope)));
}

export function createWrappedCard(surface: ButtonInteraction, period: WrappedPeriod, scope: WrappedScope): Promise<void> {
	return asOwner(surface, async () => {
		const png = await container.dataApi.renderWrappedCard({
			userId: surface.user.id,
			guildId: scope === 'guild' ? surface.guildId : null,
			displayName: surface.user.displayName,
			avatarUrl: surface.user.displayAvatarURL({ size: 128, extension: 'png' }),
			period
		});
		if (!png) throw new AppError('unavailable', '결산 카드를 만들지 못했어요. data-api 연결과 DB 설정을 확인해 주세요.');
		await surface.followUp({ files: [new AttachmentBuilder(png, { name: 'wrapped.png' })], allowedMentions: { parse: [] } });
		await show(surface, developerResultView(`${emoji('success')} 결산 카드를 이 채널에 올렸어요.`));
	});
}

export function openCloneVoices(surface: DeveloperSurface, page: number): Promise<void> {
	return asOwner(surface, async () => show(surface, cloneVoicesView(await container.ttsService.listClones(), page)));
}

export function deleteCloneVoice(surface: StringSelectMenuInteraction, voiceId: string, page: number): Promise<void> {
	return asOwner(surface, async () => {
		const tts = container.ttsService;
		const userId = surface.user.id;
		const voice = (await tts.listClones()).find(({ id }) => id === voiceId);
		if (!voice) {
			await openCloneVoices(surface, page);
			await surface.followUp({
				components: [notice(`${emoji('info')} 이미 지운 음성이에요.`)],
				flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
			});
			return;
		}
		const answer = await confirmInFollowUp(surface, {
			...deleteVoiceOptions(voice, voice.ownerUserId === userId),
			summary: voice.ownerUserId ? `만든 사람: <@${voice.ownerUserId}>` : undefined
		});
		if (answer.confirmed) {
			assertBotOwner(surface);
			try {
				await tts.deleteVoice(voice.id, { requesterUserId: userId, isAdmin: true });
				await answer.finish(notice(`${emoji('trash')} 복제 음성을 지웠어요.`));
			} catch (error) {
				container.logger.warn(`[developer] 복제 음성 ${voice.id} 삭제 실패: ${error}`);
				await answer.finish(notice(`${emoji('error')} ${ttsErrorMessage(error)}`));
			}
		}
		await openCloneVoices(surface, page);
	});
}
