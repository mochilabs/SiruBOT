import { ComponentType, type APIButtonComponentWithCustomId } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { mojiId } from '../customIds.ts';
import { emojiMakerView, type EmojiMakerViewState } from './emojiMaker.ts';

const base: EmojiMakerViewState = {
	description: '선글라스 낀 고양이',
	fromImage: false,
	candidateCount: 4,
	registered: new Map(),
	expired: false
};

function render(overrides: Partial<EmojiMakerViewState> = {}) {
	const json = emojiMakerView({ ...base, ...overrides }).toJSON();
	const rows = json.components.filter((c) => c.type === ComponentType.ActionRow);
	return {
		json,
		rows,
		buttons: rows.flatMap((row) => row.components as APIButtonComponentWithCustomId[]),
		text: json.components.flatMap((c) => (c.type === ComponentType.TextDisplay ? [c.content] : [])).join('\n')
	};
}

describe('emojiMakerView', () => {
	it('renders two images per gallery so nothing is cropped', () => {
		const galleries = render().json.components.flatMap((c) => (c.type === ComponentType.MediaGallery ? [c.items] : []));
		expect(galleries.map((items) => items.map((i) => i.media.url))).toEqual([
			['attachment://moji-1.png', 'attachment://moji-2.png'],
			['attachment://moji-3.png', 'attachment://moji-4.png']
		]);
	});

	it('puts the candidates and reroll in one row of buttons the session can decode', () => {
		const { rows, buttons } = render();
		expect(rows).toHaveLength(1);
		expect(buttons.map((b) => mojiId.decode(b.custom_id))).toEqual([
			...[0, 1, 2, 3].map((index) => ({ action: 'pick', index })),
			{ action: 'reroll' }
		]);
	});

	it('keeps a registered candidate in place but locked', () => {
		const { buttons, text } = render({ registered: new Map([[1, '<:cat:123456789012345678>']]) });
		expect(buttons.map((b) => b.disabled ?? false)).toEqual([false, true, false, false, false]);
		expect(text).toContain('<:cat:123456789012345678>');
	});

	it('drops the buttons once the time is up and keeps the model credit', () => {
		const { rows, text } = render({ expired: true });
		expect(rows).toHaveLength(0);
		expect(text).toContain('Tessera-small (CC BY-NC 4.0)');
	});

	it('uses the description as an escaped title and names drawings made only from an image', () => {
		expect(render({ description: '**별**\n고양이' }).text).toContain('\\*\\*별\\*\\* 고양이');
		const { text } = render({ description: '', fromImage: true });
		expect(text).toContain('첨부한 그림으로 만든 이모지');
		expect(text).toContain('외부 AI로 분석해 그렸어요');
	});
});
