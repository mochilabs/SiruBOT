import { emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import type { ConfirmOptions } from '../../../../lib/confirmationView.ts';
import type { ToolConfirmRequest } from '../../application/aiChat/toolConfirmation.ts';
import type { AiToolEffect } from '../../application/aiTools/index.ts';

interface ConfirmText {
	icon: AppEmojiFallbackKey;
	/** 확인 창의 제목이에요. */
	question: string;
	/** "AI가 ... 해요."의 가운데 말이에요. */
	intent: string;
	destructive?: true;
}

const EFFECT_TEXT: Record<AiToolEffect, ConfirmText> = {
	settings: { icon: 'tools', question: '서버 설정을 바꿀까요?', intent: '서버 설정을 바꾸려' },
	music: { icon: 'music_note', question: '재생을 바꿀까요?', intent: '음악을 바꾸려' },
	memory: { icon: 'robot', question: '저장된 기억을 바꿀까요?', intent: '저장된 기억을 바꾸려' },
	read: { icon: 'globe', question: '웹 페이지를 열까요?', intent: '외부 웹 페이지를 열려' }
};

const TOOL_TEXT: Readonly<Record<string, ConfirmText>> = {
	music_settings_set: { icon: 'music_note', question: '음악 설정을 바꿀까요?', intent: '음악 설정을 바꾸려' },
	music_stop: { icon: 'music_note', question: '재생을 멈추고 나갈까요?', intent: '음악을 끄고 음성 채널에서 나가려', destructive: true },
	music_remove: { icon: 'trash', question: '대기열에서 곡을 뺄까요?', intent: '대기열에서 곡을 빼려' },
	memory_save: { icon: 'robot', question: '이 내용을 기억할까요?', intent: '새로 기억하려' },
	memory_forget: { icon: 'trash', question: '기억을 지울까요?', intent: '기억을 지우려', destructive: true }
};

const TAINTED_WARNING = '채널의 다른 글이나 웹 내용 때문일 수 있어요. 직접 부탁한 일이 아니라면 취소해 주세요.';

export function toolConfirmOptions(request: ToolConfirmRequest): ConfirmOptions {
	const { icon, question, intent, destructive } = TOOL_TEXT[request.toolName] ?? EFFECT_TEXT[request.effect];
	return {
		title: `${emoji(icon)} ${question}`,
		body: [`AI가 ${intent} 해요.`, request.summary, ...(request.tainted ? [`-# ${emoji('warning')} ${TAINTED_WARNING}`] : [])].join('\n'),
		confirmLabel: '진행',
		confirmStyle: destructive ? 'danger' : 'success'
	};
}
