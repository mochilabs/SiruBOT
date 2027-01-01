import type { AiToolContext } from '../aiTools/types.ts';
import type { AiChatDeps } from './deps.ts';
import { assertChatEnabled, getAiChatPolicy } from './config.ts';
import { streamChatCompletion } from './completion.ts';
import { buildChannelDataContent, buildSystemContent, historyHasOthers, readDiscordSituation, readRecentChannelMessages } from './prompt.ts';
import { urlsInSearchOutput, urlsInText } from './knownUrls.ts';
import { estimateTokens } from './tokenBudget.ts';
import { scheduleMemoryPromotion } from './memoryPromotion.ts';
import { scheduleSummary } from './summarizer.ts';
import { ChatServiceError, type ChatConfig, type ChatContent, type ChatContentPart, type ChatMessage, type ChatTurnResult } from './types.ts';
import { appendCitedSources } from './traceCitation.ts';
import { resolveFallbackTextFromToolResults } from './agentFallback.ts';
import { fetchImageAsDataUrl, MAX_IMAGE_BYTES, normalizeImageType } from '../../../../lib/imageDataUrl.ts';
import { requiresConfirmation, TOOL_DENIED_OUTPUT, type ToolConfirmRequest } from './toolConfirmation.ts';
const MAX_TOOL_ROUNDS = 5;

async function askConfirmation(
	deps: Pick<AiChatDeps, 'logger'>,
	confirm: ((request: ToolConfirmRequest) => Promise<boolean>) | undefined,
	request: ToolConfirmRequest
): Promise<boolean> {
	if (!confirm) return false;
	try {
		return (await confirm(request)) === true;
	} catch (error) {
		deps.logger.warn('[aiChat] tool confirmation failed, treating as denied:', error);
		return false;
	}
}

const MAX_IMAGES_PER_MESSAGE = 3;

export interface ChatImage {
	url: string;
	contentType: string | null;
}

export function collectImageUrls(attachments: ReadonlyArray<{ url: string; contentType: string | null; size?: number | null }>): ChatImage[] {
	return attachments
		.filter((a) => {
			if (!normalizeImageType(a.contentType)) return false;
			if (typeof a.size === 'number' && a.size > MAX_IMAGE_BYTES) return false;
			return Boolean(a.url);
		})
		.slice(0, MAX_IMAGES_PER_MESSAGE)
		.map((a) => ({ url: a.url, contentType: a.contentType }));
}

/** URL을 그대로 넘기면 Gemini가 `image/*` 형식으로 거절해 `data:` URL로 변환해요. */
async function toImageDataUrls(deps: Pick<AiChatDeps, 'logger'>, images: readonly ChatImage[] | undefined): Promise<string[]> {
	if (!images?.length) return [];
	const results = await Promise.allSettled(images.map((image) => fetchImageAsDataUrl(image.url, image.contentType)));
	return results.flatMap((result) => {
		if (result.status === 'fulfilled') return [result.value];
		deps.logger.warn(`[aiChat] 첨부 이미지를 받지 못해 빼고 보내요: ${result.reason}`);
		return [];
	});
}

function buildUserContent(prompt: string, images?: string[]): ChatContent {
	if (!images?.length) return prompt;
	const parts: ChatContentPart[] = [];
	const text = prompt.trim();
	if (text) parts.push({ type: 'text', text });
	for (const url of images) parts.push({ type: 'image_url', image_url: { url } });
	return parts;
}

/**
 * 한 턴의 AI 대화를 agent 루프로 수행해요.
 * 1) 시스템 프롬프트(페르소나 + 사용자 기억 + 최근 대화 기록)와 질문으로 요청
 * 2) tool_calls가 오면 도구를 실행하고 결과를 되돌려 반복 (최대 MAX_TOOL_ROUNDS)
 * 3) 최종 답변을 채널 히스토리(DB)에 저장하고 단기 기억을 갱신해요
 *
 * 히스토리에는 사용자/어시스턴트 텍스트만 저장하고 도구 흔적은 남기지 않아요.
 */
export async function runChatTurn(
	deps: AiChatDeps,
	options: {
		channelId: string;
		prompt: string;
		config: ChatConfig;
		toolContext: AiToolContext;
		/** 사용자 메시지에 함께 보낼 첨부 이미지 (미지정 시 텍스트만 전송) */
		images?: readonly ChatImage[];
		/** 대화 기록에 남길 화자 표시명 (미지정 시 '사용자') */
		author?: string;
		/** 원문 Discord 메시지 ID — 삭제/편집 시 기록도 동기화돼요 */
		userMessageId?: string;
		/** 봇 답변 메시지 ID (중간에 보이는 라이브 메시지) — 삭제 시 기록에서 빠져요 */
		assistantMessageId?: string;
		/** 방금 입력한 메시지 등 채널 최근 채팅 블록에서 제외할 메시지 ID */
		excludeMessageId?: string;
		/** 중지 버튼용 사용자 취소 신호 — abort되면 chat_cancelled 오류로 멈춰요 */
		signal?: AbortSignal;
		/** 확인이 필요한 도구 호출을 요청자에게 물어요 — true면 실행, 없으면 확인이 필요한 호출은 모두 거절돼요 */
		confirmToolCall?: (request: ToolConfirmRequest) => Promise<boolean>;
		onDelta?: (fullText: string) => void | Promise<void>;
		onStatus?: (status: string) => void | Promise<void>;
	}
): Promise<ChatTurnResult> {
	const { channelId, config } = options;
	const userId = options.toolContext.userId;
	const throwIfCancelled = () => {
		if (options.signal?.aborted) throw new ChatServiceError('chat_cancelled', '응답 생성을 중지했어요.');
	};

	if (!options.toolContext.guildId) throw new ChatServiceError('chat_disabled', 'AI 채팅은 서버에서만 쓸 수 있어요.');
	const policy = await getAiChatPolicy(deps, options.toolContext.guildId);
	assertChatEnabled(policy, channelId);

	deps.history.setChannelGuild(channelId, options.toolContext.guildId);
	// 정책 확인 후, 서로 독립적인 맥락 조회를 함께 시작한다.
	const [, recentMessages, memoryBlock, situation, imageDataUrls] = await Promise.all([
		deps.history.loadChannelHistory(channelId),
		readRecentChannelMessages(deps, channelId, userId, options.excludeMessageId),
		deps.memory.buildPromptBlock(userId).catch((error) => {
			deps.logger.error('[aiChat] failed to load user memory:', error);
			return null;
		}),
		readDiscordSituation(deps, options.toolContext.guildId, userId),
		toImageDataUrls(deps, options.images)
	]);

	const history = deps.history.getChannelHistoryState(channelId);
	const systemContent = buildSystemContent(memoryBlock, situation?.trusted);
	const channelData = buildChannelDataContent(
		history,
		recentMessages,
		deps.getContextTokenBudget() - estimateTokens(systemContent),
		situation?.untrusted
	);
	const messages: ChatMessage[] = [
		{ role: 'system', content: systemContent },
		...(channelData ? [{ role: 'user' as const, content: channelData }] : []),
		{ role: 'user', content: buildUserContent(options.prompt, imageDataUrls) }
	];

	let answer = '';
	const memoryChanges = new Set<string>();
	let forceNoTools = false;
	// 외부 도구 결과와 채널 내 타인 발화를 구분해 오염 수준을 추적해요 — 한 번 켜지면 턴이 끝날 때까지 유지돼요
	const historyTainted = recentMessages?.fromOthers === true || historyHasOthers(history, userId);
	let externalContentTainted = false;
	const knownUrls = new Set(urlsInText(options.prompt));
	for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
		throwIfCancelled();
		const result = await streamChatCompletion(deps.logger, {
			messages,
			config,
			tools: round < MAX_TOOL_ROUNDS && !forceNoTools ? deps.tools.getDefinitions() : undefined,
			signal: options.signal,
			onDelta: options.onDelta
		});

		if (result.toolCalls.length === 0) {
			const content = result.content.trim();
			if (!content && round > 0 && round < MAX_TOOL_ROUNDS && !forceNoTools) {
				// 도구 실행 이후 모델이 빈 응답을 반환한 경우 도구 정의 없이 최종 답변 생성을 1회 유도해요
				deps.logger.warn('[aiChat] empty content after tool calls, retrying final answer without tools');
				forceNoTools = true;
				continue;
			}
			answer = content;
			break;
		}

		messages.push({ role: 'assistant', content: result.content, tool_calls: result.toolCalls });
		for (const toolCall of result.toolCalls) {
			throwIfCancelled();
			const effect = deps.tools.getEffect(toolCall.name);
			const tainted = externalContentTainted || historyTainted;
			if (
				requiresConfirmation(
					effect,
					{ externalContent: externalContentTainted, historyHasOthers: historyTainted },
					{ toolName: toolCall.name, rawArguments: toolCall.arguments }
				) ||
				deps.tools.needsConfirm(toolCall.name, toolCall.arguments, { knownUrls, tainted })
			) {
				// 확인을 받기 전에는 도구를 실행하지 않아요. 확인 수단이 없거나 실패해도 거절로 봐요 (fail-closed).
				const approved = await askConfirmation(deps, options.confirmToolCall, {
					toolName: toolCall.name,
					effect: effect!,
					summary: deps.tools.describeCall(toolCall.name, toolCall.arguments),
					tainted
				});
				throwIfCancelled();
				if (!approved) {
					messages.push({ role: 'tool', tool_call_id: toolCall.id, content: TOOL_DENIED_OUTPUT });
					continue;
				}
			}
			await options.onStatus?.(deps.tools.getStatus(toolCall.name, toolCall.arguments));
			// 외부 내용은 결과가 대화에 들어가기 전에 표시해요 — 실패 결과에도 외부 문구가 섞일 수 있어서 성공 여부와 상관없어요
			if (deps.tools.returnsExternalContent(toolCall.name)) externalContentTainted = true;
			const output = await deps.tools.execute(toolCall.name, toolCall.arguments, options.toolContext);
			if (toolCall.name === 'web_search') for (const url of urlsInSearchOutput(output)) knownUrls.add(url);
			if (toolCall.name.startsWith('memory_') && isOkOutput(output)) memoryChanges.add(toolCall.name);
			messages.push({ role: 'tool', tool_call_id: toolCall.id, content: output });
		}
	}

	if (!answer) {
		const fallback = resolveFallbackTextFromToolResults(messages);
		if (fallback) {
			answer = fallback;
		} else {
			throw new ChatServiceError('chat_empty_response', 'AI가 빈 답장을 보냈어요. 잠시 후 다시 시도해 주세요.');
		}
	}
	answer = appendCitedSources(answer, messages);
	// 턴 저장 직전 중지 클릭도 반영해요 — 저장 후 취소가 무시되는 창을 닫아요
	throwIfCancelled();

	const imageCount = options.images?.length ?? 0;
	const hasPrompt = Boolean(options.prompt.trim());
	const at = Date.now();
	// 이미지만 있는 턴도 기록에 남겨요 (라인에 "[이미지 N장]"으로 표시돼요)
	const userTurn: ChatMessage[] =
		hasPrompt || imageCount > 0
			? [
					{
						role: 'user',
						content: options.prompt,
						author: options.author ?? '사용자',
						userId,
						at,
						...(options.userMessageId ? { messageId: options.userMessageId } : {}),
						...(imageCount > 0 ? { imageCount } : {})
					}
				]
			: [];
	deps.history.pushChannelHistory(channelId, ...userTurn, { role: 'assistant', content: answer, at, messageId: options.assistantMessageId });

	// 넘친 오래된 대화가 있으면 백그라운드에서 요약으로 압축해요
	scheduleSummary(deps, channelId, config);

	let turnStored = false;
	// 잊어 달라고 한 턴에는 지울 내용이 그대로 적혀 있어서 단기 기억에 남기지 않아요
	if (hasPrompt && !memoryChanges.has('memory_forget')) {
		turnStored = await deps.memory
			.pushTurn(userId, channelId, options.prompt, answer, {
				tainted: externalContentTainted || historyTainted,
				hadMemory: memoryBlock !== null
			})
			.catch((error) => {
				deps.logger.error('[aiChat] failed to push short-term memory:', error);
				return false;
			});
		// 단기 기억이 충분히 쌓이면 백그라운드에서 장기 기억으로 승격해요 (응답 지연 없음, 배치 단위라 비용 낮음)
		scheduleMemoryPromotion(deps, userId, config);
	}

	const memorySaved = turnStored || memoryChanges.has('memory_save');
	const memoryNotice = memorySaved && (await claimMemoryNotice(deps, userId));
	const memoryForgotten = memoryChanges.has('memory_forget') && !memoryChanges.has('memory_save');
	return {
		answer,
		memoryUpdated: memoryChanges.size > 0,
		...(memoryForgotten ? { memoryForgotten } : {}),
		...(memoryNotice ? { memoryNotice } : {})
	};
}

function isOkOutput(output: string): boolean {
	try {
		const parsed: unknown = JSON.parse(output);
		return Boolean(parsed && typeof parsed === 'object' && 'status' in parsed && parsed.status === 'ok');
	} catch {
		return false;
	}
}

async function claimMemoryNotice(deps: Pick<AiChatDeps, 'memory' | 'logger'>, userId: string): Promise<boolean> {
	try {
		return await deps.memory.claimFirstNotice(userId);
	} catch (error) {
		deps.logger.error('[aiChat] failed to claim memory notice:', error);
		return false;
	}
}
