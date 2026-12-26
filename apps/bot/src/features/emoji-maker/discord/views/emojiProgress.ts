import { createContainer, emoji, emojiProgressBar } from '@sirubot/utils';
import { escapeMarkdown, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';

export const PREVIEW_FILE_NAME = 'moji-preview.png';

export interface EmojiProgressViewState {
	description: string;
	fromImage: boolean;
	readDone: boolean;
	queueAhead: number | null;
	drawing: { step: number; total: number } | null;
	hasPreview: boolean;
}

function stageLine(state: EmojiProgressViewState): string {
	if (state.drawing) {
		const { step, total } = state.drawing;
		const ratio = total > 0 ? Math.min(1, step / total) : 0;
		return `${emoji('palette')} 그리고 있어요…\n${emojiProgressBar(ratio)} ${Math.round(ratio * 100)}%`;
	}
	if (state.queueAhead) return `${emoji('hourglass')} 차례를 기다리고 있어요… 앞에 **${state.queueAhead}명**`;
	if (state.readDone) return `${emoji('palette')} 그릴 준비를 하고 있어요…`;
	return `${emoji('mag')} ${state.fromImage ? '그림을 살펴보고 있어요…' : '설명을 읽고 있어요…'}`;
}

export function emojiProgressView(state: EmojiProgressViewState) {
	const subject = escapeMarkdown(state.description.replace(/\s+/g, ' ')) || '첨부한 그림';
	const lines = [`### ${emoji('sparkle')} 이모지 만들기`, `> ${subject}`, stageLine(state)];
	if (state.fromImage) lines.push('-# 그림은 외부 AI로 분석하고, 결과는 나만 보여요');

	const container = createContainer().addTextDisplayComponents((text) => text.setContent(lines.join('\n')));
	if (state.hasPreview) {
		container.addMediaGalleryComponents(
			new MediaGalleryBuilder().addItems(
				new MediaGalleryItemBuilder().setURL(`attachment://${PREVIEW_FILE_NAME}`).setDescription('그리는 중인 후보')
			)
		);
	}
	return container;
}
