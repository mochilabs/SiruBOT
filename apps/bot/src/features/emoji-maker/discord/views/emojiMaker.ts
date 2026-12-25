import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { commandCode } from '../../../../lib/commandMention.ts';
import { mojiId } from '../customIds.ts';

export interface EmojiMakerViewState {
	description: string;
	fromImage: boolean;
	candidateCount: number;
	registered: ReadonlyMap<number, string>;
	expired: boolean;
	feedback?: string;
}

const GALLERY_COLUMNS = 2;
const MODEL_CREDIT = 'Tessera-small (CC BY-NC 4.0)';

export const candidateFileName = (index: number) => `moji-${index + 1}.png`;

/** 후보는 4장이라 다시 그리기까지 버튼 5개가 한 줄에 들어가요. */
function candidateRow(state: EmojiMakerViewState) {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		...Array.from({ length: state.candidateCount }, (_, index) =>
			new ButtonBuilder()
				.setCustomId(mojiId.encode('pick', { index }))
				.setLabel(`${index + 1}번`)
				.setStyle(ButtonStyle.Secondary)
				.setDisabled(state.registered.has(index))
		),
		new ButtonBuilder().setCustomId(mojiId.encode('reroll')).setLabel('다시 그리기').setEmoji(emoji('repeat')).setStyle(ButtonStyle.Secondary)
	);
}

function statusLines(state: EmojiMakerViewState): string[] {
	const lines: string[] = [];
	if (state.registered.size > 0) lines.push(`${emoji('success')} 등록한 이모지: ${[...state.registered.values()].join(' ')}`);
	if (state.feedback) lines.push(state.feedback);
	if (state.expired) {
		lines.push(`-# 시간이 지나 버튼을 닫았어요. 새로 만들려면 ${commandCode('emojimaker', '을/를')} 다시 써 주세요`);
	} else {
		if (state.registered.size < state.candidateCount) lines.push('마음에 드는 번호를 누르면 서버 이모지로 등록해요.');
		lines.push('-# 등록하려면 서버 이모지 관리 권한이 필요해요, 5분 동안 쓸 수 있어요');
	}
	if (state.fromImage) lines.push('-# 첨부한 이미지는 외부 AI로 분석해 그렸어요');
	return [...lines, `-# ${MODEL_CREDIT}`];
}

export function emojiMakerView(state: EmojiMakerViewState) {
	const title = escapeMarkdown(state.description.replace(/\s+/g, ' ')) || '첨부한 그림으로 만든 이모지';
	const container = createContainer().addTextDisplayComponents((text) => text.setContent(`### ${emoji('smile')} ${title}`));

	// 한 묶음에 3장 이상 넣으면 디스코드가 그림의 위아래를 잘라요.
	for (let start = 0; start < state.candidateCount; start += GALLERY_COLUMNS) {
		const gallery = new MediaGalleryBuilder();
		for (let i = start; i < Math.min(start + GALLERY_COLUMNS, state.candidateCount); i++) {
			gallery.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${candidateFileName(i)}`).setDescription(`${i + 1}번 후보`));
		}
		container.addMediaGalleryComponents(gallery);
	}

	container.addTextDisplayComponents((text) => text.setContent(statusLines(state).join('\n')));
	return state.expired ? container : container.addActionRowComponents(candidateRow(state));
}
