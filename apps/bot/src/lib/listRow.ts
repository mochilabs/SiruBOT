import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';

const MAX_ACTIONS = 3;

interface ListRowProps {
	/** 1부터 세요. */
	page: number;
	pages: number;
	turnId: (page: number, direction: 'prev' | 'next') => string;
	/** 가장 자주 쓰는 버튼부터, 화살표와 한 줄에 들어가게 세 개까지예요. */
	actions: ButtonBuilder[];
}

/** 쪽을 넘기는 목록 화면은 모두 이 버튼 줄을 써요. 규칙은 component-view 스킬의 "List screens"에 있어요. */
export function listRow({ page, pages, turnId, actions }: ListRowProps): ActionRowBuilder<ButtonBuilder> {
	if (actions.length > MAX_ACTIONS) throw new RangeError(`목록 버튼은 ${MAX_ACTIONS}개까지예요.`);
	const arrow = (direction: 'prev' | 'next', target: number) =>
		new ButtonBuilder()
			.setCustomId(turnId(target, direction))
			.setEmoji(emoji(direction === 'prev' ? 'page_prev' : 'page_next'))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(target < 1 || target > pages);
	const arrows = pages > 1 ? [arrow('prev', page - 1), arrow('next', page + 1)] : [];
	return new ActionRowBuilder<ButtonBuilder>().addComponents(...arrows, ...actions);
}

/** 목록 맨 아래 작은 글씨에 넣는 쪽 번호예요. 한 쪽뿐이면 비워요. */
export const pageText = (page: number, pages: number): string | null => (pages > 1 ? `${page}/${pages}쪽` : null);
