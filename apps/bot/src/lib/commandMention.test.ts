import { describe, expect, it } from 'vitest';
import { commandCode, commandLabel } from './commandMention.ts';

describe('명령 이름 표기', () => {
	it('이름 끝소리에 맞는 조사를 붙여요', () => {
		expect(commandLabel('play')).toBe('/재생');
		expect(commandLabel('play', '으로/로')).toBe('/재생으로');
		expect(commandLabel('announce', '으로/로')).toBe('/공지로');
		expect(commandCode('settings', '을/를')).toBe('`/설정`을');
		expect(commandCode('emojimaker', '을/를')).toBe('`/이모지만들기`를');
	});
});
