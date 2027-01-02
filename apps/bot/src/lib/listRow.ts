import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type OverflowMenuBuilder } from 'discord.js';

const MAX_BUTTONS = 5;

interface ListRowProps {
	/** 1부터 세요. */
	page: number;
	pages: number;
	turnId: (page: number, direction: 'prev' | 'next') => string;
	/** 번호를 눌러 이동하는 입력창을 여는 버튼 ID예요. 넣으면 화살표 사이에 번호 버튼이 생겨요. */
	jumpId?: string;
	/** 가장 자주 쓰는 버튼부터 넣어요. 화살표만 있으면 세 개, 번호 버튼도 있으면 두 개까지예요. */
	actions: ButtonBuilder[];
	/** 덜 쓰는 동작과 되돌릴 수 없는 동작을 모은 ⋯ 메뉴예요. 버튼 한 자리를 써요. */
	menu?: OverflowMenuBuilder;
}

/** 쪽을 넘기는 목록 화면은 모두 이 버튼 줄을 써요. 규칙은 component-view 스킬의 "List screens"에 있어요. */
export function listRow({ page, pages, turnId, jumpId, actions, menu }: ListRowProps): ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder> {
	const maxActions = MAX_BUTTONS - (jumpId ? 3 : 2) - (menu ? 1 : 0);
	if (actions.length > maxActions) throw new RangeError(`목록 버튼은 ${maxActions}개까지예요.`);
	const arrow = (direction: 'prev' | 'next', target: number) =>
		new ButtonBuilder()
			.setCustomId(turnId(target, direction))
			.setEmoji(emoji(direction === 'prev' ? 'page_prev' : 'page_next'))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(target < 1 || target > pages);
	const number = jumpId ? [new ButtonBuilder().setCustomId(jumpId).setLabel(`${page}/${pages}`).setStyle(ButtonStyle.Secondary)] : [];
	const pager = pages > 1 ? [arrow('prev', page - 1), ...number, arrow('next', page + 1)] : [];
	return new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(...pager, ...actions, ...(menu ? [menu] : []));
}

/** 목록 맨 아래 작은 글씨에 넣는 쪽 번호예요. 번호 버튼이 없는 화면에서 써요. */
export const pageText = (page: number, pages: number): string | null => (pages > 1 ? `${page}/${pages}쪽` : null);
