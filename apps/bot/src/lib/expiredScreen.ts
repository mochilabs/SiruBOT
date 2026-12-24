import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { notice } from './notice.ts';
import { reopenId, type ReopenableScreen } from './screenIds.ts';

const reopenButton = (screen: ReopenableScreen) =>
	new ButtonBuilder()
		.setCustomId(reopenId.encode('open', { screen }))
		.setLabel('다시 열기')
		.setEmoji(emoji('repeat'))
		.setStyle(ButtonStyle.Secondary);

/**
 * [다시 열기]는 `ReopenScreenHandler`가 받아서 같은 메시지에 화면을 다시 열어요.
 * 입력창처럼 다르게 여는 화면은 버튼을 직접 넘기고, 다시 열 수 없는 화면은 비워 둬요.
 */
export function expiredScreen(reopen?: ReopenableScreen | ButtonBuilder) {
	const view = notice(`${emoji('clock')} 시간이 지나 이 화면을 닫았어요.`);
	if (!reopen) return view;
	const button = typeof reopen === 'string' ? reopenButton(reopen) : reopen;
	return view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(button));
}
