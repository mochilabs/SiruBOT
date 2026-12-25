import { emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown, StringSelectMenuBuilder, type ContainerBuilder } from 'discord.js';
import { TTS_VOICE_VISIBILITY_LABELS, voiceLanguagesText, type TtsVoice } from '../../features/tts/index.ts';
import { notice } from '../../lib/notice.ts';
import type { StoreReloadResult } from '../../lib/reloadStores.ts';
import { truncateText } from '../../lib/text.ts';
import type { EmojiUploadResult } from '../../services/appEmojiManager.ts';
import { developerId, WRAPPED_PERIODS, WRAPPED_SCOPES, type WrappedPeriod, type WrappedScope } from '../customIds.ts';
import { formatDayHourMinute } from '../utils/uptime.ts';

export const EMOJI_PAGE_SIZE = 30;
export const VOICE_PAGE_SIZE = 10;
const FAILED_NAMES_MAX = 20;
const EVAL_CODE_MAX = 600;
const EVAL_TEXT_MAX = 3_800;

const PERIOD_LABELS: Record<WrappedPeriod, string> = { month: '최근 30일', year: '올해', all: '전체' };
const SCOPE_LABELS: Record<WrappedScope, string> = { all: '모든 서버', guild: '이 서버' };

export interface DeveloperNode {
	id: string;
	address: string;
	connected: boolean;
	stats: { players: number; playing: number; cpu: number; memoryUsed: number; memoryTotal: number; uptimeMs: number } | null;
}

export interface DeveloperShard {
	id: number;
	state: 'ready' | 'connecting' | 'disconnected';
	guilds: number;
	ping: number;
}

export interface DeveloperStatus {
	version: string;
	commands: number;
	emojis: number | null;
	nodes: DeveloperNode[];
	shards: DeveloperShard[];
	shardCount: number;
	managed: boolean;
	players: number;
	heapUsed: number;
	voicesEnabled: boolean;
}

const button = (customId: string, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
const iconButton = (customId: string, label: string, icon: AppEmojiFallbackKey, style?: ButtonStyle) =>
	button(customId, label, style).setEmoji(emoji(icon));
const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
const backButton = () => button(developerId.encode('menu'), '개발자 메뉴로');
const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024).toLocaleString()}MB`;
const lastPageOf = (count: number, size: number) => Math.max(0, Math.ceil(count / size) - 1);

function pageOf<T>(items: readonly T[], page: number, size: number) {
	const last = lastPageOf(items.length, size);
	const current = Math.min(page, last);
	return { current, last, shown: items.slice(current * size, (current + 1) * size) };
}

function pageButtons(action: 'emojiList' | 'voices', current: number, last: number): ButtonBuilder[] {
	if (last === 0) return [];
	const turn = (page: number, icon: AppEmojiFallbackKey, disabled: boolean) =>
		new ButtonBuilder()
			.setCustomId(developerId.encode(action, { page }))
			.setEmoji(emoji(icon))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(disabled);
	return [turn(Math.max(0, current - 1), 'arrow_back', current === 0), turn(Math.min(last, current + 1), 'arrow_forward', current === last)];
}

function nodeLines({ id, address, connected, stats }: DeveloperNode): string[] {
	const name = `${emoji(connected ? 'status_on' : 'status_error')} **노드 ${id}**`;
	if (!stats) return [name, `-# ${address}`];
	return [
		`${name}, 플레이어 ${stats.playing}/${stats.players}, CPU ${(stats.cpu * 100).toFixed(1)}%`,
		`-# ${address}, 메모리 ${megabytes(stats.memoryUsed)} / ${megabytes(stats.memoryTotal)}, ${formatDayHourMinute(stats.uptimeMs / 1000)} 켜짐`
	];
}

const SHARD_ICONS: Record<DeveloperShard['state'], AppEmojiFallbackKey> = {
	ready: 'status_on',
	connecting: 'status_wait',
	disconnected: 'status_error'
};
const SHARD_NOTES: Record<DeveloperShard['state'], string> = { ready: '', connecting: ', 연결하는 중', disconnected: ', 연결 끊김' };

function shardLine({ id, state, guilds, ping }: DeveloperShard): string {
	const latency = ping >= 0 ? `${ping}ms` : '지연 시간 재는 중';
	return `${emoji(SHARD_ICONS[state])} **샤드 ${id}**, 서버 ${guilds.toLocaleString()}개, ${latency}${SHARD_NOTES[state]}`;
}

export function developerMenuView(status: DeveloperStatus): ContainerBuilder {
	const emojis = status.emojis === null ? [] : [`앱 이모지 ${status.emojis}개`];
	const lines = [
		`### ${emoji('tools')} 개발자 메뉴`,
		[`버전 ${status.version}`, `명령어 ${status.commands}개`, ...emojis].join(', '),
		...(status.nodes.length > 0 ? status.nodes.flatMap(nodeLines) : [`${emoji('status_error')} 연결된 노드가 없어요.`]),
		...status.shards.map(shardLine),
		`-# 샤드 매니저 ${status.managed ? '연결됨' : '없음'}, 전체 샤드 ${status.shardCount}개, 플레이어 ${status.players}개, 봇 메모리 ${megabytes(status.heapUsed)}`
	];
	const buttons = [
		iconButton(developerId.encode('reload'), '명령어 다시 불러오기', 'repeat'),
		iconButton(developerId.encode('eval'), '코드 실행', 'dashboard'),
		iconButton(developerId.encode('emojis'), '앱 이모지', 'smile'),
		iconButton(developerId.encode('wrapped', { period: 'month', scope: 'all' }), '결산 카드', 'chart')
	];
	if (status.voicesEnabled) buttons.push(iconButton(developerId.encode('voices', { page: 0 }), '복제 음성 관리', 'mic'));
	return notice(truncateText(lines.join('\n'), 3_900)).addActionRowComponents(row(...buttons));
}

export function developerResultView(message: string): ContainerBuilder {
	return notice(message).addActionRowComponents(row(backButton()));
}

export function developerFailureView(reason: string): ContainerBuilder {
	return developerResultView(`### ${emoji('error')} 명령어를 실행하지 못했어요\n${truncateText(reason, 1_500)}`);
}

export function reloadingView(): ContainerBuilder {
	return notice(`${emoji('hourglass')} 명령어를 다시 불러오고 있어요.`);
}

export function reloadResultView(stores: readonly StoreReloadResult[]): ContainerBuilder {
	const commands = stores.find(({ storeName }) => storeName === 'commands');
	const failed = stores.flatMap((store) => store.failed.map((name) => `\`${store.storeName}/${name}\``));
	const loaded = (commands?.total ?? 0) - (commands?.failed.length ?? 0);
	const others = stores.filter(({ storeName, total }) => storeName !== 'commands' && total > 0);
	const lines = [
		`${emoji('success')} 명령어 ${loaded}개를 다시 불러왔어요.`,
		others.length > 0
			? `-# 함께 불러온 것: ${others.map(({ storeName, total, failed: f }) => `${storeName} ${total - f.length}개`).join(', ')}`
			: null,
		failed.length > 0
			? `${emoji('error')} 불러오지 못한 것 ${failed.length}개: ${failed.slice(0, FAILED_NAMES_MAX).join(', ')}${failed.length > FAILED_NAMES_MAX ? ' 외' : ''}`
			: null
	];
	return developerResultView(lines.filter((line) => line !== null).join('\n'));
}

export function appEmojiView(registered: number, missing: number | null): ContainerBuilder {
	const waiting = missing === null ? '올릴 그림이 있는 폴더를 찾지 못했어요' : `아직 안 올린 이모지 ${missing}개`;
	const hasSource = missing !== null;
	return notice(`### ${emoji('smile')} 앱 이모지\n등록된 이모지 ${registered}개, ${waiting}`).addActionRowComponents(
		row(
			iconButton(developerId.encode('emojiSync'), '새 이모지 올리기', 'arrow_up', ButtonStyle.Primary).setDisabled(!hasSource),
			button(developerId.encode('emojiReupload'), '전부 다시 올리기', ButtonStyle.Danger).setDisabled(!hasSource),
			button(developerId.encode('emojiList', { page: 0 }), '목록 보기').setDisabled(registered === 0),
			backButton()
		)
	);
}

export function appEmojiListView(emojis: readonly { id: string; name: string }[], page: number): ContainerBuilder {
	const { current, last, shown } = pageOf(emojis, page, EMOJI_PAGE_SIZE);
	const lines = [
		`### ${emoji('smile')} 앱 이모지 ${emojis.length}개`,
		...shown.map(({ id, name }) => `<:${name}:${id}> ${name} \`${id}\``),
		last > 0 ? `-# ${current + 1}/${last + 1}쪽` : null
	];
	return notice(lines.filter((line) => line !== null).join('\n')).addActionRowComponents(
		row(...pageButtons('emojiList', current, last), button(developerId.encode('emojis'), '앱 이모지로'), backButton())
	);
}

export function emojiReuploadConfirmView(): ContainerBuilder {
	return notice(
		`### ${emoji('warning')} 앱 이모지를 전부 지우고 다시 올릴까요?\n이모지 ID가 모두 새로 바뀌고, 다시 올리는 동안 이모지가 잠깐 안 보일 수 있어요.`
	).addActionRowComponents(
		row(button(developerId.encode('emojiReuploadConfirm'), '전부 다시 올리기', ButtonStyle.Danger), button(developerId.encode('emojis'), '취소'))
	);
}

export function emojiUploadingView(): ContainerBuilder {
	return notice(
		`${emoji('hourglass')} 이모지를 올리고 있어요. 몇 분 걸릴 수 있어요.\n-# 15분이 지나도 이 화면이 그대로면 앱 이모지를 다시 열어 확인해 주세요.`
	);
}

export function emojiUploadResultView(kind: 'sync' | 'reupload', { created, failed }: EmojiUploadResult): ContainerBuilder {
	const done = kind === 'sync' ? `새 이모지 ${created}개를 올렸어요.` : `앱 이모지 ${created}개를 다시 올렸어요.`;
	const lines = [
		`${emoji('success')} ${kind === 'sync' && created === 0 ? '새로 올린 이모지는 없어요. 이모지 정보는 새로 읽었어요.' : done}`,
		failed > 0 ? `${emoji('warning')} ${failed}개는 올리지 못했어요. 자세한 내용은 로그에 있어요.` : null
	];
	return developerResultView(lines.filter((line) => line !== null).join('\n'));
}

function choiceRow<T extends string>(customId: string, placeholder: string, labels: Record<T, string>, values: readonly T[], picked: T) {
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
		new StringSelectMenuBuilder()
			.setCustomId(customId)
			.setPlaceholder(placeholder)
			.addOptions(values.map((value) => ({ label: labels[value], value, default: value === picked })))
	);
}

export function wrappedPickerView(period: WrappedPeriod, scope: WrappedScope): ContainerBuilder {
	return notice(
		`### ${emoji('chart')} 결산 카드\n기간: ${PERIOD_LABELS[period]}, 범위: ${SCOPE_LABELS[scope]}\n만든 카드는 이 채널에 모두가 보이게 올라가요.`
	)
		.addActionRowComponents(choiceRow(developerId.encode('wrappedPeriod', { scope }), '기간을 골라요', PERIOD_LABELS, WRAPPED_PERIODS, period))
		.addActionRowComponents(choiceRow(developerId.encode('wrappedScope', { period }), '범위를 골라요', SCOPE_LABELS, WRAPPED_SCOPES, scope))
		.addActionRowComponents(
			row(button(developerId.encode('wrappedCreate', { period, scope }), '카드 만들기', ButtonStyle.Primary), backButton())
		);
}

export function wrappedCreatingView(): ContainerBuilder {
	return notice(`${emoji('hourglass')} 결산 카드를 만들고 있어요.`);
}

function voiceDetail(voice: TtsVoice): string[] {
	return [voice.visibility ? TTS_VOICE_VISIBILITY_LABELS[voice.visibility] : null, voiceLanguagesText(voice.languages) || null].filter(
		(part) => part !== null
	);
}

export function cloneVoicesView(voices: readonly TtsVoice[], page: number, feedback: string | null = null): ContainerBuilder {
	const { current, last, shown } = pageOf(voices, page, VOICE_PAGE_SIZE);
	const lines = [
		feedback,
		`### ${emoji('mic')} 복제 음성 관리 (${voices.length})`,
		...(shown.length > 0
			? shown.map((voice) =>
					[
						`**${escapeMarkdown(truncateText(voice.name, 80))}**`,
						voice.ownerUserId ? `<@${voice.ownerUserId}>` : '만든 사람 모름',
						...voiceDetail(voice)
					].join(', ')
				)
			: ['아직 만든 복제 음성이 없어요.']),
		last > 0 ? `-# ${current + 1}/${last + 1}쪽` : null
	];
	const view = notice(lines.filter((line) => line !== null).join('\n'));
	if (shown.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(developerId.encode('voiceDelete', { page: current }))
					.setPlaceholder('지울 음성을 골라요')
					.addOptions(
						shown.map((voice) => ({
							label: truncateText(voice.name, 100),
							description: truncateText([`만든 사람 ${voice.ownerUserId ?? '모름'}`, ...voiceDetail(voice)].join(', '), 100),
							value: voice.id
						}))
					)
			)
		);
	}
	return view.addActionRowComponents(row(...pageButtons('voices', current, last), backButton()));
}

const codeBlock = (text: string) => `\`\`\`js\n${text}\n\`\`\``;
/** 실행 결과에 ```가 있으면 코드 상자가 중간에 닫혀요. */
const fenceSafe = (text: string) => text.replaceAll('```', '`\u200b`\u200b`\u200b');

export function evalResultView(code: string, result: string, success: boolean): ContainerBuilder {
	const shownCode = truncateText(fenceSafe(code), EVAL_CODE_MAX);
	const shownResult = truncateText(fenceSafe(result), EVAL_TEXT_MAX - shownCode.length);
	const title = success ? `${emoji('success')} 코드를 실행했어요` : `${emoji('error')} 코드를 실행하지 못했어요`;
	return developerResultView(`### ${title}\n${codeBlock(shownCode)}\n**결과**\n${codeBlock(shownResult)}`);
}
