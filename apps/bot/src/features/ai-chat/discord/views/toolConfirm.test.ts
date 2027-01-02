import { describe, expect, it } from 'vitest';
import { toolConfirmOptions } from './toolConfirm.ts';

describe('toolConfirmOptions', () => {
	it('하려는 일을 제목으로 묻고, 바뀌는 내용을 모두 보여줘요', () => {
		const { title, body } = toolConfirmOptions({
			toolName: 'bot_settings_set',
			effect: 'settings',
			summary: '서버 봇 설정 변경\n- 고정 채널 → `음악`',
			tainted: false
		});
		expect(title).toContain('서버 설정을 바꿀까요?');
		expect(body).toContain('AI가 서버 설정을 바꾸려 해요.');
		expect(body).toContain('- 고정 채널 → `음악`');
		expect(body).not.toContain('웹 내용');
	});

	it('외부 내용이 섞인 턴이면 웹 내용 때문일 수 있다고 알려요', () => {
		const options = toolConfirmOptions({
			toolName: 'music_stop',
			effect: 'music',
			summary: '대기열을 비우고 재생을 멈춘 뒤 음성 채널에서 내보내기',
			tainted: true
		});
		expect(options.title).toContain('재생을 멈추고 나갈까요?');
		expect(options.body).toContain('대기열을 비우고');
		expect(options.body).toContain('웹 내용 때문일 수 있어요');
		expect(options.confirmStyle).toBe('danger');
	});

	it('모르는 도구도 무엇을 바꾸는지 물어요', () => {
		const { title, body } = toolConfirmOptions({ toolName: 'new_tool', effect: 'memory', summary: '`new_tool`', tainted: false });
		expect(title).toContain('저장된 기억을 바꿀까요?');
		expect(body).toContain('`new_tool`');
	});
});
