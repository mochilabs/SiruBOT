import { createContainer, emoji } from '@sirubot/utils';
import { ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { truncateText } from '../../../../lib/text.ts';
import { lyricsId } from '../customIds.ts';
import type { LyricsViewMode } from '../utils/lyricsText.ts';

const LYRICS_TEXT_DISPLAY_LIMIT = 4000;

export const LYRICS_BUTTON_IDS = {
	mode: lyricsId.encode('mode'),
	search: lyricsId.encode('search'),
	refresh: lyricsId.encode('refresh'),
	live: lyricsId.encode('live'),
	liveStop: lyricsId.encode('liveStop')
} as const;

const MODE_LABELS: ReadonlyArray<{ mode: LyricsViewMode; label: string }> = [
	{ mode: 'original', label: '원문만' },
	{ mode: 'translation', label: '번역만' },
	{ mode: 'both', label: '원문과 번역' }
];

export interface LyricsViewOptions {
	translation: 'ready' | 'pending' | 'none';
	mode: LyricsViewMode;
	disabled?: boolean;
	live?: boolean;
}

export function lyricsView(trackName: string, lyrics: string, options: LyricsViewOptions) {
	const { translation, mode, live, disabled = false } = options;
	const container = createContainer().addTextDisplayComponents((text) =>
		text.setContent(truncateText(`### ${emoji('mic')} ${trackName}\n\n${lyrics}`, LYRICS_TEXT_DISPLAY_LIMIT))
	);

	if (translation === 'ready') {
		container.addActionRowComponents((row) =>
			row.addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(LYRICS_BUTTON_IDS.mode)
					.setPlaceholder('가사 보기를 골라요')
					.setDisabled(disabled)
					.addOptions(MODE_LABELS.map((item) => ({ label: item.label, value: item.mode, default: item.mode === mode })))
			)
		);
	} else if (translation === 'pending') {
		container.addTextDisplayComponents((text) => text.setContent('-# 한국어 번역을 준비하고 있어요. 잠시 후 눌러 주세요.'));
	}

	const button = (id: string, label: string, style = ButtonStyle.Secondary) =>
		new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
	const buttons: ButtonBuilder[] = [];
	if (live) buttons.push(button(LYRICS_BUTTON_IDS.live, '실시간으로 보기', ButtonStyle.Primary));
	if (translation === 'pending') buttons.push(button(LYRICS_BUTTON_IDS.refresh, '번역 불러오기'));
	buttons.push(button(LYRICS_BUTTON_IDS.search, '다른 곡 가사'));
	return container.addActionRowComponents((row) => row.addComponents(...buttons));
}

export function liveLyricsView(trackName: string, liveText: string) {
	return createContainer()
		.addTextDisplayComponents((text) =>
			text.setContent(truncateText(`### ${emoji('mic')} ${trackName}\n\n${liveText}`, LYRICS_TEXT_DISPLAY_LIMIT))
		)
		.addActionRowComponents((row) =>
			row.addComponents(new ButtonBuilder().setCustomId(LYRICS_BUTTON_IDS.liveStop).setLabel('실시간 끄기').setStyle(ButtonStyle.Secondary))
		);
}
