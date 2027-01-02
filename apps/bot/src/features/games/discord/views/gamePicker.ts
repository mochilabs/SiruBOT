import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { gameId } from '../customIds.ts';
import { textContainer } from './textContainer.ts';

export function gamePickerView() {
	const button = (customId: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
	return textContainer([`### ${emoji('gamepad')} 무엇을 할까요?`, '주사위 결과는 채널에 보이고, 나머지는 나만 봐요.']).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			button(gameId.encode('diceOpen'), '주사위', ButtonStyle.Primary),
			button(gameId.encode('rpsAgain'), '가위바위보', ButtonStyle.Secondary),
			button(gameId.encode('guessStart'), '숫자맞히기', ButtonStyle.Secondary)
		)
	);
}
