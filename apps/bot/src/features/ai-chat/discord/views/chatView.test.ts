import { ComponentType, type APITextDisplayComponent } from 'discord.js';
import { describe, expect, it } from 'vitest';

import { setAppEmojiIdMap } from '@sirubot/utils';
import { CITED_SOURCES_HEADING } from '../../application/aiChat/traceCitation.ts';
import { finalPayloads, livePayload, statusPayload, stoppedPayload, type ChatPayload } from './chatView.ts';

function textsIn(payload: ChatPayload): string[] {
	return payload.components.flatMap((component): string[] => {
		const json = component.toJSON();
		const texts: APITextDisplayComponent[] = json.type === ComponentType.Section ? json.components : [json];
		return texts.map((text) => text.content);
	});
}

const totalTextChars = (payload: ChatPayload) => textsIn(payload).reduce((sum, text) => sum + text.length, 0);

function messageTexts(payloads: ChatPayload[]): string[] {
	return payloads.map((p) => textsIn(p).join('\n'));
}

describe('finalPayloads V2 메시지 분할 및 4000자 상한', () => {
	it('3900자 이하는 단일 V2 메시지로 반환해요', () => {
		expect(messageTexts(finalPayloads('짧은 답장'))).toEqual(['짧은 답장']);
		const payloads = finalPayloads('x'.repeat(3_900), { memoryUpdated: true });
		expect(payloads).toHaveLength(1);
		expect(totalTextChars(payloads[0]!)).toBeLessThanOrEqual(4_000);
		expect(messageTexts(payloads)[0]).toContain('새로 기억했어요.');
	});

	it('3900자를 넘으면 각 4000자 이하의 후속 V2 메시지들로 분할해요', () => {
		const payloads = finalPayloads('x'.repeat(3_901), { memoryUpdated: true });
		expect(payloads).toHaveLength(2);
		expect(payloads.every((p) => totalTextChars(p) <= 4_000)).toBe(true);
		expect(messageTexts(payloads)[0]).toBe('x'.repeat(3_900));
		expect(messageTexts(payloads)[1]).toContain('x');
		expect(messageTexts(payloads)[1]).toContain('새로 기억했어요.');
	});

	it('출처 제목은 화면에 그릴 때만 앱 이모지로 바꿔요', () => {
		setAppEmojiIdMap({ source: '1' });
		const text = messageTexts(finalPayloads(`답장\n\n${CITED_SOURCES_HEADING}\n> -# [1] [제목](https://a.example)`))[0];
		expect(text).toContain('> -# <:source:1> **사용한 출처**\n> -# [1]');
	});

	it('대화만 저장된 첫 답장에도 기억 안내를 붙여요', () => {
		const text = messageTexts(finalPayloads('답장', { memoryUpdated: false, memoryNotice: true }))[0];
		expect(text).toContain('-# ');
		expect(text).toContain('새로 기억한 게 있어요. `/개인정보`에서');
	});

	it('기억을 지우기만 한 턴은 지웠다고 알려요', () => {
		const text = messageTexts(finalPayloads('답장', { memoryUpdated: true, memoryForgotten: true }))[0];
		expect(text).toContain('기억을 지웠어요.');
		expect(text).not.toContain('새로 기억했어요');
	});

	it('답이 없는 동안은 작은 글씨나 커서 없이 하는 일과 중지 버튼만 보여요', () => {
		const thinking = JSON.stringify(livePayload('', 'k1').components);
		expect(thinking).toContain('생각하고 있어요…');
		expect(thinking).not.toMatch(/-# |▍/);
		expect(thinking).toContain('"label":"중지"');
		expect(messageTexts([livePayload('내일은 맑아요', 'k1')])).toEqual(['내일은 맑아요▍']);
		expect(messageTexts([stoppedPayload()])).toEqual(['⏹️ 답변을 멈췄어요.']);
	});

	it('답하는 동안 중지 버튼은 글 오른쪽에 붙고, 다 답하면 사라져요', () => {
		for (const running of [livePayload('', 'k1'), livePayload('내일은 맑아요', 'k1'), statusPayload('검색하고 있어요', 'k1')]) {
			expect(running.components.map((component) => component.toJSON())).toEqual([
				expect.objectContaining({ type: ComponentType.Section, accessory: expect.objectContaining({ label: '중지' }) })
			]);
		}
		expect(JSON.stringify(finalPayloads('내일은 맑아요'))).not.toContain('중지');
	});

	it('코드펜스 중간에서 자르지 않고 펜스 앞에서 끊어요', () => {
		const payloads = finalPayloads(`${'a'.repeat(3_000)}\`\`\`${'b'.repeat(5_000)}`);
		const texts = messageTexts(payloads);
		expect(texts[0]).toBe('a'.repeat(3_000));
		expect(texts[1]?.startsWith('```')).toBe(true);
	});

	it('4메시지를 넘는 긴 답장은 마지막 메시지에 잘림 안내를 붙이고 모든 메시지가 4000자를 넘지 않아요', () => {
		const payloads = finalPayloads('y'.repeat(20_000), { memoryUpdated: true });
		expect(payloads).toHaveLength(4);
		for (const p of payloads) {
			expect(totalTextChars(p)).toBeLessThanOrEqual(4_000);
		}
		const lastText = messageTexts(payloads)[3]!;
		expect(lastText).toContain('답장이 너무 길어 잘렸어요');
		expect(lastText).toContain('새로 기억했어요.');
	});

	it('livePayload도 4000자를 넘지 않아요', () => {
		expect(totalTextChars(livePayload('z'.repeat(10_000), 'k1'))).toBeLessThanOrEqual(4_000);
	});
});
