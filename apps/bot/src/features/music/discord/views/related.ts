import { createContainer, emoji } from '@sirubot/utils';
import { lineNumber } from '../../../../lib/text.ts';

export const autoplayEmoji = (enabled: boolean) => emoji(enabled ? 'autoplay' : 'autoplay_off');

export function relatedUpdated(related: boolean) {
	return createContainer().addTextDisplayComponents((textDisplay) =>
		textDisplay.setContent(`${autoplayEmoji(related)} 추천 곡 자동재생을 ${related ? '켰어요.' : '껐어요.'}`)
	);
}

export function relatedCurrent(related: boolean) {
	return createContainer().addTextDisplayComponents((textDisplay) =>
		textDisplay.setContent(`${autoplayEmoji(related)} 현재 추천 곡 자동 재생은 **${related ? '켜져' : '꺼져'}** 있어요.`)
	);
}

export function recommendAdded(titles: string[]) {
	const listLines = titles.map((title, index) => `${lineNumber(index + 1)} **${title}**`);
	return createContainer().addTextDisplayComponents((textDisplay) =>
		textDisplay.setContent([`${emoji('sparkle')} 추천 곡 **${titles.length}곡**을 대기열에 추가했어요.`, ...listLines].join('\n'))
	);
}
