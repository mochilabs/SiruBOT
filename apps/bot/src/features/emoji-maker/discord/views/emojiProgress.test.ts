import { describe, expect, it } from 'vitest';
import { emojiProgressView, type EmojiProgressViewState } from './emojiProgress.ts';

const base: EmojiProgressViewState = {
	description: '선글라스 낀 고양이',
	fromImage: false,
	readDone: false,
	queueAhead: null,
	drawing: null,
	hasPreview: false
};
const text = (state: Partial<EmojiProgressViewState>) => JSON.stringify(emojiProgressView({ ...base, ...state }).toJSON());

describe('emojiProgressView', () => {
	it('shows only the current stage', () => {
		expect(text({})).toContain('설명을 읽고 있어요');
		expect(text({ fromImage: true })).toContain('그림을 살펴보고 있어요');
		expect(text({ readDone: true })).toContain('그릴 준비를 하고 있어요');

		const queued = text({ readDone: true, queueAhead: 2 });
		expect(queued).toContain('앞에 **2명**');
		expect(queued).not.toContain('준비');
		expect(text({ readDone: true, queueAhead: 0 })).toContain('그릴 준비를 하고 있어요');

		const drawing = text({ readDone: true, queueAhead: 2, drawing: { step: 8, total: 16 }, hasPreview: true });
		expect(drawing).toContain('50%');
		expect(drawing).not.toContain('차례를');
		expect(drawing).toContain('attachment://moji-preview.png');
	});

	it('says the picture goes to an external AI only when there is one', () => {
		expect(text({})).not.toContain('외부 AI');
		expect(text({ fromImage: true })).toContain('외부 AI');
	});
});
