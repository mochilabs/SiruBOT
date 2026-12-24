import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { notice } from './notice.ts';
import { reopenId, type ReopenableScreen } from './screenIds.ts';

/** 버튼은 `ReopenScreenHandler`가 받아서 같은 메시지에 화면을 다시 열어요. */
export function expiredScreen(screen: ReopenableScreen) {
	return notice(`${emoji('clock')} 시간이 지나 이 화면을 닫았어요.`).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(reopenId.encode('open', { screen }))
				.setLabel('다시 열기')
				.setEmoji(emoji('repeat'))
				.setStyle(ButtonStyle.Secondary)
		)
	);
}
