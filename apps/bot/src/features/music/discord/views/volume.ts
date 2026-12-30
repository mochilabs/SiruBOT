import { createContainer, emoji, emojiProgressBar, volumeToEmoji } from '@sirubot/utils';

function row(label: string, value: number, maxValue: number): string {
	return `${volumeToEmoji(value)} **${label}** ${emojiProgressBar(value / maxValue)} \`${value}%\``;
}

export function volumeOverview({ volume, ttsVolume, ttsDuck }: { volume: number; ttsVolume: number; ttsDuck: number }) {
	return createContainer()
		.addTextDisplayComponents((textDisplay) => textDisplay.setContent(`### ${emoji('volume_up')} 지금 볼륨`))
		.addTextDisplayComponents((textDisplay) =>
			textDisplay.setContent(
				[row('노래', volume, 150), row('읽어주는 목소리', ttsVolume, 150), row('읽어주는 동안 노래', Math.round(ttsDuck * 100), 100)].join(
					'\n'
				)
			)
		);
}

export function volumeUpdated({ volume, isPlaying }: { volume: number; isPlaying: boolean }) {
	const nextTime = isPlaying ? '' : `\n-# ${emoji('sparkle')} 다음에 노래를 틀 때부터 적용돼요.`;
	return createContainer().addTextDisplayComponents((textDisplay) =>
		textDisplay.setContent(`${volumeToEmoji(volume)} 볼륨을 **${volume}%**로 바꿨어요.${nextTime}`)
	);
}
