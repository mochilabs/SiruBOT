import { createContainer, emoji, emojiProgressBar, volumeToEmoji } from '@sirubot/utils';
import { josa } from '../../../../lib/josa.ts';

export type VolumeTarget = 'music' | 'tts' | 'duck';

type volumeUpdatedProps = {
	volume: number;
	target: VolumeTarget;
	isPlaying: boolean;
};

function row(label: string, value: number, maxValue: number): string {
	return `${volumeToEmoji(value)} **${label}** ${emojiProgressBar(value / maxValue)} \`${value}%\``;
}

export function volumeOverview({ volume, ttsVolume, ttsDuck }: { volume: number; ttsVolume: number; ttsDuck: number }) {
	return createContainer()
		.addTextDisplayComponents((textDisplay) => textDisplay.setContent(`### ${emoji('volume_up')} 지금 볼륨`))
		.addTextDisplayComponents((textDisplay) =>
			textDisplay.setContent(
				[row('노래', volume, 150), row('낭독 목소리', ttsVolume, 150), row('낭독 중 노래', Math.round(ttsDuck * 100), 100)].join('\n')
			)
		);
}

export function volumeUpdated({ volume, target, isPlaying }: volumeUpdatedProps) {
	const label = target === 'music' ? '노래 볼륨' : target === 'tts' ? '낭독 목소리 볼륨' : '낭독 중 노래 볼륨';
	return createContainer().addTextDisplayComponents((textDisplay) =>
		textDisplay.setContent(
			`${volumeToEmoji(volume)} ${isPlaying ? '현재 ' : ''}${label}${josa(label, '을/를')} **${volume}%**로 설정했어요.${!isPlaying ? `\n-# ${emoji('sparkle')} 설정된 볼륨은 다음 재생 시 적용돼요.` : ''}`
		)
	);
}
