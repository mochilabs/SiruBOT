import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, TextDisplayBuilder } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { commandCode } from '../../../../lib/commandMention.ts';
import { CITED_SOURCES_HEADING } from '../../application/aiChat/traceCitation.ts';
import { chatCancelId } from '../customIds.ts';

const DISCORD_V2_TEXT_LIMIT = 4_000;
const FINAL_SEGMENT_LIMIT = 3_900;
const MAX_FINAL_SEGMENTS = 4;
const TYPING_CURSOR = '▍';
const TRUNCATED_SUFFIX = '\n... (답장이 너무 길어 잘렸어요)';

export interface MemoryChange {
	memoryUpdated?: boolean;
	memoryForgotten?: boolean;
	memoryNotice?: boolean;
}

function memoryFooter({ memoryUpdated, memoryForgotten, memoryNotice }: MemoryChange): string | null {
	if (memoryNotice) {
		return `-# ${emoji('robot')} 이 대화에서 새로 기억한 게 있어요. ${commandCode('privacy')}에서 보고, 지우거나 끌 수 있어요.`;
	}
	if (memoryForgotten) return `-# ${emoji('trash')} 기억을 지웠어요.`;
	return memoryUpdated ? `-# ${emoji('robot')} 새로 기억했어요.` : null;
}

export interface ChatPayload {
	components: (TextDisplayBuilder | ActionRowBuilder<ButtonBuilder>)[];
	flags: MessageFlags.IsComponentsV2;
	allowedMentions: { parse: [] };
}

function clampSingleText(text: string, maxLen: number): string {
	return text.length <= maxLen ? text : text.slice(0, maxLen);
}

function splitTextForDisplay(text: string): string[] {
	if (text.length <= FINAL_SEGMENT_LIMIT) return [text];
	const chunks: string[] = [];
	let remaining = text;
	let inFence = false;
	while (remaining.length > 0 && chunks.length < MAX_FINAL_SEGMENTS) {
		if (remaining.length <= FINAL_SEGMENT_LIMIT) {
			chunks.push(remaining);
			break;
		}
		let breakIdx = -1;
		const slice = remaining.slice(0, FINAL_SEGMENT_LIMIT);
		const fenceRegex = /```/g;
		while (fenceRegex.exec(slice) !== null) {
			inFence = !inFence;
		}
		if (!inFence) {
			breakIdx = remaining.lastIndexOf('\n', FINAL_SEGMENT_LIMIT);
			if (breakIdx < FINAL_SEGMENT_LIMIT * 0.5) {
				breakIdx = remaining.lastIndexOf(' ', FINAL_SEGMENT_LIMIT);
			}
		} else {
			const fenceStart = remaining.lastIndexOf('```', FINAL_SEGMENT_LIMIT);
			if (fenceStart > FINAL_SEGMENT_LIMIT * 0.3) breakIdx = fenceStart;
		}
		if (breakIdx < Math.floor(FINAL_SEGMENT_LIMIT * 0.3)) breakIdx = FINAL_SEGMENT_LIMIT;
		const chunk = remaining.slice(0, breakIdx).trimEnd();
		chunks.push(chunk || remaining.slice(0, FINAL_SEGMENT_LIMIT));
		remaining = remaining.slice(breakIdx).trimStart();
	}
	if (remaining && chunks.length >= MAX_FINAL_SEGMENTS) {
		chunks[MAX_FINAL_SEGMENTS - 1] = `${chunks[MAX_FINAL_SEGMENTS - 1]}${TRUNCATED_SUFFIX}`;
	}
	return chunks.length > 0 ? chunks : ['…'];
}

function payload(components: (TextDisplayBuilder | ActionRowBuilder<ButtonBuilder>)[]): ChatPayload {
	const flags = (MessageFlags.IsComponentsV2 | MessageFlags.SuppressNotifications) as MessageFlags.IsComponentsV2;
	return { components, flags, allowedMentions: { parse: [] } };
}

/** 중지 버튼 행 — 컨테이너 없이 TextDisplay 바로 아래 최상단 ActionRow로 붙여요 */
function runningStopRow(cancelKey: string): ActionRowBuilder<ButtonBuilder> {
	const stopButton = new ButtonBuilder()
		.setCustomId(chatCancelId.encode('stop', { cancelKey }))
		.setLabel('중지')
		.setEmoji(emoji('stop'))
		.setStyle(ButtonStyle.Secondary);
	return new ActionRowBuilder<ButtonBuilder>().addComponents(stopButton);
}

/** 스트리밍 중 본문 — 아직 답이 없으면 생각 중 표시. 커서로 타이핑 감각을 내고 cancelKey를 주면 중지 버튼을 붙여요 */
export function livePayload(text: string, cancelKey?: string): ChatPayload {
	let body = text.trim();
	if (!body) return statusPayload(`${emoji('speech')} 생각하고 있어요…`, cancelKey);
	if (body.length > FINAL_SEGMENT_LIMIT) body = splitTextForDisplay(body)[0] ?? body.slice(0, FINAL_SEGMENT_LIMIT);
	body = clampSingleText(body, DISCORD_V2_TEXT_LIMIT - TYPING_CURSOR.length);
	const components: (TextDisplayBuilder | ActionRowBuilder<ButtonBuilder>)[] = [new TextDisplayBuilder().setContent(`${body}${TYPING_CURSOR}`)];
	if (cancelKey) components.push(runningStopRow(cancelKey));
	return payload(components);
}

/** 도구/작업 진행 상태 한 줄 — cancelKey를 주면 중지 버튼을 붙여요 */
export function statusPayload(status: string, cancelKey?: string): ChatPayload {
	const components: (TextDisplayBuilder | ActionRowBuilder<ButtonBuilder>)[] = [
		new TextDisplayBuilder().setContent(clampSingleText(status, DISCORD_V2_TEXT_LIMIT))
	];
	if (cancelKey) components.push(runningStopRow(cancelKey));
	return payload(components);
}

/** 사용자가 중지 버튼을 눌렀을 때 */
export function stoppedPayload(): ChatPayload {
	return payload([new TextDisplayBuilder().setContent(`${emoji('stop')} 답변을 멈췄어요.`)]);
}

/** 최종 답변 — Discord V2 메시지당 TextDisplay 4,000자 제한을 지키도록 메시지 단위로 분할해요 */
export function finalPayloads(text: string, memory: MemoryChange = {}): ChatPayload[] {
	const body = text.trim().replace(CITED_SOURCES_HEADING, `> -# ${emoji('source')} **사용한 출처**`);
	const chunks = splitTextForDisplay(body || '…');
	const footer = memoryFooter(memory);
	return chunks.map((chunk, index) => {
		const lastFooter = index === chunks.length - 1 ? footer : null;
		const maxChunkLen = DISCORD_V2_TEXT_LIMIT - (lastFooter?.length ?? 0);
		const components: TextDisplayBuilder[] = [new TextDisplayBuilder().setContent(clampSingleText(chunk, maxChunkLen))];
		if (lastFooter) components.push(new TextDisplayBuilder().setContent(lastFooter));
		return payload(components);
	});
}

/** 오류 표시 */
export function errorPayload(message: string): ChatPayload {
	const prefix = `${emoji('error')} `;
	const body = clampSingleText(message, DISCORD_V2_TEXT_LIMIT - prefix.length);
	return payload([new TextDisplayBuilder().setContent(`${prefix}${body}`)]);
}
