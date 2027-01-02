import { MenuActionItemStyle, OverflowMenuBuilder, parseEmoji, type APIMessageComponentEmoji } from 'discord.js';

const MAX_ITEMS = 8;

export interface MenuItem {
	label: string;
	icon?: string;
	disabled?: boolean;
	/** 지우거나 비우는 것처럼 되돌릴 수 없는 동작이에요. */
	danger?: boolean;
	to: { customId: string } | { url: string };
}

export interface MenuGroup {
	title?: string;
	items: MenuItem[];
}

function toApiEmoji(icon: string): APIMessageComponentEmoji | undefined {
	if (/^\d{17,19}$/.test(icon)) return { id: icon };
	const parsed = parseEmoji(icon);
	if (!parsed) return undefined;
	return {
		...(parsed.id ? { id: parsed.id } : {}),
		...(parsed.name ? { name: parsed.name } : {}),
		...(parsed.animated ? { animated: true } : {})
	};
}

/** 버튼 줄 끝에 놓는 ⋯ 메뉴예요. 누르면 버튼이 아니라 MenuActionItem 상호작용이 와요. */
export function overflowMenu(...groups: MenuGroup[]): OverflowMenuBuilder {
	const shown = groups.filter(({ items }) => items.length > 0);
	if (shown.reduce((count, { items }) => count + items.length, 0) > MAX_ITEMS)
		throw new RangeError(`⋯ 메뉴에는 ${MAX_ITEMS}개까지 넣을 수 있어요.`);
	return new OverflowMenuBuilder().addGroups(
		shown.map(({ title, items }) => (group) => {
			if (title) group.setLabel(title);
			return group.addComponents(
				items.map(({ label, icon, disabled = false, danger = false, to }) => (item) => {
					item.setLabel(label).setDisabled(disabled);
					if ('url' in to) item.setStyle(MenuActionItemStyle.Link).setURL(to.url);
					else item.setStyle(danger ? MenuActionItemStyle.Danger : MenuActionItemStyle.Default).setCustomId(to.customId);
					const apiEmoji = icon ? toApiEmoji(icon) : undefined;
					return apiEmoji ? item.setEmoji(apiEmoji) : item;
				})
			);
		})
	);
}
