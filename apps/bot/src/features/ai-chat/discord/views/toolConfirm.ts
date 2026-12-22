import type { ToolConfirmRequest } from '../../application/aiChat/toolConfirmation.ts';
import type { AiToolEffect } from '../../application/aiTools/index.ts';

const EFFECT_TEXT: Record<AiToolEffect, string> = {
	settings: '서버 설정을 바꾸려고',
	music: '음악을 제어하려고',
	memory: '저장된 기억을 바꾸려고',
	read: '외부 웹 페이지를 열려고'
};

export function toolConfirmText(request: ToolConfirmRequest): { title: string; description: string } {
	const lines = [`AI가 ${EFFECT_TEXT[request.effect]} 해요.`, request.summary];
	if (request.tainted) {
		lines.push('-# 채널의 다른 글이나 웹 내용의 영향을 받은 요청일 수 있어요. 직접 부탁한 일이 아니라면 취소해 주세요.');
	}
	lines.push('진행할까요?');
	return { title: 'AI 요청 확인', description: lines.join('\n') };
}
