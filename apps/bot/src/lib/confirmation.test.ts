import { describe, expect, it, vi } from 'vitest';
import { confirm, confirmAction, confirmInFollowUp } from './confirmation.ts';
import { confirmId } from './confirmationId.ts';
import { renderConfirmText } from './confirmationView.ts';

function makeMessage(pressed: 'yes' | 'no' | 'timeout') {
	const update = vi.fn(async () => undefined);
	const awaitMessageComponent = vi.fn(async (options: { filter: (button: unknown) => boolean }) => {
		if (pressed === 'timeout') throw new Error('time');
		const sessionId = lastSessionId();
		const button = { customId: confirmId.encode(pressed, { sessionId }), user: { id: 'u1' }, update };
		expect(options.filter(button)).toBe(true);
		return button;
	});
	return { id: 'm1', awaitMessageComponent, update };
}

let rendered: unknown[] = [];
function lastSessionId(): string {
	const text = JSON.stringify(rendered);
	const match = /confirm:v1:yes:([A-Za-z0-9_.-]+)/.exec(text);
	if (!match) throw new Error('yes 버튼 ID를 찾지 못했어요');
	return match[1]!;
}

function makeSurface(pressed: 'yes' | 'no' | 'timeout') {
	const message = makeMessage(pressed);
	const editReply = vi.fn(async (options: { components: unknown[] }) => {
		rendered = options.components;
		return message;
	});
	return { surface: { user: { id: 'u1' }, editReply } as never, editReply, message };
}

describe('confirm', () => {
	it('예를 누르면 confirmed와 finish를 돌려주고 finish는 같은 응답을 결과로 바꿔요', async () => {
		const { surface, editReply } = makeSurface('yes');
		const result = await confirm(surface, { title: '제목', body: '본문', confirmLabel: '진행' });
		expect(result.confirmed).toBe(true);
		expect(JSON.stringify(editReply.mock.calls[0])).toContain('진행');
		if (!result.confirmed) return;
		await result.finish({} as never);
		expect(editReply).toHaveBeenCalledTimes(2);
	});

	it('아니요를 누르면 cancelled예요', async () => {
		const { surface } = makeSurface('no');
		expect(await confirm(surface, { title: '제목', body: '본문' })).toEqual({ confirmed: false, reason: 'cancelled' });
	});

	it('시간이 지나면 timeout이고 응답을 취소 안내로 바꿔요', async () => {
		const { surface, editReply } = makeSurface('timeout');
		expect(await confirm(surface, { title: '제목', body: '본문' })).toEqual({ confirmed: false, reason: 'timeout' });
		expect(editReply).toHaveBeenCalledTimes(2);
	});

	it('confirmAction은 boolean을 돌려줘요', async () => {
		expect(await confirmAction(makeSurface('yes').surface, '제목', '설명')).toBe(true);
		expect(await confirmAction(makeSurface('no').surface, '제목', '설명')).toBe(false);
	});
});

describe('confirmInFollowUp', () => {
	function makeComponent(pressed: 'yes' | 'no' | 'timeout', state: { deferred: boolean; replied: boolean } = { deferred: true, replied: false }) {
		const message = makeMessage(pressed);
		const followUp = vi.fn(async (options: { components: unknown[] }) => {
			rendered = options.components;
			return message;
		});
		const editReply = vi.fn(async () => undefined);
		return { interaction: { user: { id: 'u1' }, ...state, followUp, editReply } as never, followUp, editReply };
	}

	it('deferUpdate나 reply를 하지 않았으면 오류를 던져요', () => {
		const { interaction } = makeComponent('yes', { deferred: false, replied: false });
		expect(() => confirmInFollowUp(interaction, { title: '제목', body: '본문' })).toThrow();
	});

	it('원래 메시지는 건드리지 않고 후속 메시지로 묻고, finish는 그 후속 메시지를 고쳐요', async () => {
		const { interaction, followUp, editReply } = makeComponent('yes');
		const result = await confirmInFollowUp(interaction, { title: '제목', body: '본문' });
		expect(followUp).toHaveBeenCalledTimes(1);
		if (!result.confirmed) throw new Error('confirmed여야 해요');
		await result.finish({} as never);
		expect(editReply).toHaveBeenCalledWith(expect.objectContaining({ message: 'm1' }));
	});

	it('시간이 지나면 후속 메시지를 취소 안내로 바꿔요', async () => {
		const { interaction, editReply } = makeComponent('timeout');
		expect(await confirmInFollowUp(interaction, { title: '제목', body: '본문' })).toEqual({ confirmed: false, reason: 'timeout' });
		expect(editReply).toHaveBeenCalledWith(expect.objectContaining({ message: 'm1' }));
	});
});

describe('renderConfirmText', () => {
	it('섹션 본문을 제목, 글머리 기호, 동의 문구와 함께 그려요', () => {
		const text = renderConfirmText({
			title: '복제 전에 읽어 주세요',
			body: [{ heading: '책임', text: '모든 책임은 회원님에게 있어요.', bullets: ['첫째', '둘째'] }],
			summary: '이름 **샘플**',
			acknowledgement: '예를 누르면 동의한 것으로 봐요.'
		});
		expect(text).toContain('### 복제 전에 읽어 주세요');
		expect(text).toContain('**책임**');
		expect(text).toContain('- 첫째');
		expect(text).toContain('**예를 누르면 동의한 것으로 봐요.**');
	});

	it('너무 긴 본문은 잘라서 컴포넌트 글자 수 한도를 지켜요', () => {
		expect(renderConfirmText({ title: 't', body: 'a'.repeat(10_000) }).length).toBeLessThan(4_000);
	});
});
