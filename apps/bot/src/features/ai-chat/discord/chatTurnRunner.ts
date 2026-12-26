import type { ConfirmOptions } from '../../../lib/confirmationView.ts';
import { ChatServiceError, type AiChat, type ChatConfig, type ChatImage, type ChatTurnResult } from '../application/aiChatService.ts';
import type { AiToolContext } from '../application/aiTools/index.ts';
import { toolConfirmOptions } from './views/toolConfirm.ts';
import { errorPayload, finalPayloads, livePayload, statusPayload, stoppedPayload, type ChatPayload } from './views/chatView.ts';

const GENERIC_ERROR_TEXT = '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

export interface ChatTurnScreen {
	create(cancelKey: string): Promise<{ id: string }>;
	edit(payload: ChatPayload): Promise<unknown>;
	sendFollowUp?(payload: ChatPayload): Promise<unknown>;
	confirm(options: ConfirmOptions): Promise<boolean>;
}

export interface ChatTurnInvocation {
	runChatTurn: AiChat['runChatTurn'];
	registerChatAbort: AiChat['registerChatAbort'];
	releaseChatAbort: AiChat['releaseChatAbort'];
	config: ChatConfig;
	userId: string;
	channelId: string;
	prompt: string;
	images: readonly ChatImage[];
	toolContext: AiToolContext;
	author: string;
	screen: ChatTurnScreen;
	userMessageId?: string;
	excludeMessageId?: string;
}

export async function runChatTurnToScreen(invocation: ChatTurnInvocation): Promise<void> {
	const { key: cancelKey, controller } = invocation.registerChatAbort(invocation.userId);
	const edit = async (payload: ReturnType<typeof livePayload>) => {
		await invocation.screen.edit(payload).catch(() => undefined);
	};

	try {
		const live = await invocation.screen.create(cancelKey);

		let lastEditAt = 0;
		const onDelta = async (text: string) => {
			const now = Date.now();
			if (now - lastEditAt < invocation.config.streamUpdateMs || !text) return;
			lastEditAt = now;
			await edit(livePayload(text, cancelKey));
		};
		const onStatus = async (status: string) => {
			lastEditAt = Date.now();
			await edit(statusPayload(status, cancelKey));
		};

		let turn: ChatTurnResult;
		try {
			turn = await invocation.runChatTurn({
				channelId: invocation.channelId,
				prompt: invocation.prompt,
				config: invocation.config,
				toolContext: invocation.toolContext,
				images: invocation.images,
				signal: controller.signal,
				author: invocation.author,
				assistantMessageId: live.id,
				...(invocation.userMessageId ? { userMessageId: invocation.userMessageId } : {}),
				...(invocation.excludeMessageId ? { excludeMessageId: invocation.excludeMessageId } : {}),
				confirmToolCall: (request) => invocation.screen.confirm(toolConfirmOptions(request)),
				onDelta,
				onStatus
			});
		} catch (error) {
			if (error instanceof ChatServiceError) {
				await edit(error.identifier === 'chat_cancelled' ? stoppedPayload() : errorPayload(error.message));
				return;
			}
			await edit(errorPayload(GENERIC_ERROR_TEXT));
			throw error;
		}

		if (controller.signal.aborted) {
			await edit(stoppedPayload());
			return;
		}

		const [firstPayload, ...followUps] = finalPayloads(turn.answer, turn);
		if (firstPayload) await edit(firstPayload);
		for (const followUp of followUps) {
			await invocation.screen.sendFollowUp?.(followUp).catch(() => undefined);
		}
	} finally {
		invocation.releaseChatAbort(cancelKey);
	}
}
