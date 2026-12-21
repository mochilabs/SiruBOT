import type { ConfirmOptions } from './confirmationView.ts';

export const AI_ENABLE_CONFIRM: ConfirmOptions = {
	title: 'AI 채팅을 서버 기본값으로 켤까요?',
	body: [
		{
			bullets: [
				'봇을 멘션하거나 답장한 메시지의 내용이 외부 AI 모델로 전송돼요.',
				'채널 대화 기록과 요약이 저장되고, 90일 동안 쓰이지 않으면 자동으로 지워져요.',
				'따로 끈 채널을 빼고 서버의 모든 채널에서 답해요. 채널별로는 `/설정`에서 언제든 끌 수 있어요.'
			]
		}
	],
	confirmLabel: '켜기',
	confirmStyle: 'primary',
	cancelLabel: '취소'
};
