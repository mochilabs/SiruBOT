import { MenuActionItemStyle } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { overflowMenu, type MenuItem } from './overflowMenu.ts';

const item = (label: string, options: Partial<MenuItem> = {}): MenuItem => ({ label, to: { customId: label }, ...options });

describe('overflowMenu', () => {
	it('위험한 동작은 빨갛게, 주소는 링크로 만들고 빈 묶음은 빼요', () => {
		const { groups } = overflowMenu(
			{ items: [item('a', { icon: '<:mic:123456789012345678>' }), { label: 'b', to: { url: 'https://example.com' } }] },
			{ items: [] },
			{ title: '지우기', items: [item('c', { danger: true })] }
		).toJSON();
		expect(groups).toHaveLength(2);
		expect(groups[0]!.components).toMatchObject([
			{ custom_id: 'a', style: MenuActionItemStyle.Default, emoji: { id: '123456789012345678' } },
			{ url: 'https://example.com', style: MenuActionItemStyle.Link }
		]);
		expect(groups[1]).toMatchObject({ label: '지우기', components: [{ custom_id: 'c', style: MenuActionItemStyle.Danger }] });
	});

	it('여덟 개가 넘으면 막아요', () => {
		expect(() => overflowMenu({ items: Array.from({ length: 9 }, (_, index) => item(String(index))) })).toThrow(RangeError);
	});
});
