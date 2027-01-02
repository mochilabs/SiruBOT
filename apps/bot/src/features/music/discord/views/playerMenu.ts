import { addSeparator, createContainer, emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ModalBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ContainerBuilder,
	type ModalActionRowComponentBuilder
} from 'discord.js';
import type { RepeatMode } from 'lavalink-client';
import { controllerId, PLAYER_SCREENS, type PlayerScreen } from '../customIds.ts';
import { autoplayEmoji } from './related.ts';
import { repeatEmoji } from './repeat.ts';

const SCREENS = {
	lyrics: { label: '가사', icon: 'mic' },
	playlist: { label: '플레이리스트', icon: 'folder' },
	save: { label: '담기', icon: 'inbox_tray' },
	recommend: { label: '추천 곡', icon: 'sparkle' },
	recent: { label: '최근 곡', icon: 'clock' },
	filter: { label: '필터', icon: 'spectrum' },
	volume: { label: '볼륨', icon: 'volume_up' },
	seek: { label: '시간 이동', icon: 'arrow_forward' }
} as const satisfies Record<PlayerScreen, { label: string; icon: AppEmojiFallbackKey }>;

export const isPlayerScreen = (value: string | undefined): value is PlayerScreen => PLAYER_SCREENS.some((screen) => screen === value);

/** 고정 패널에서는 하트를 누른 뒤에 다른 목록을 골라서, 담기를 따로 두지 않아요. */
const PINNED_SCREENS = PLAYER_SCREENS.filter((screen) => screen !== 'save');

/** 고정 패널에 늘 떠 있는 메뉴예요. */
export function playerMenuRow(): ActionRowBuilder<StringSelectMenuBuilder> {
	const menu = new StringSelectMenuBuilder()
		.setCustomId(controllerId.encode('more'))
		.setPlaceholder('더 보기')
		.addOptions(
			PINNED_SCREENS.map((screen) =>
				new StringSelectMenuOptionBuilder().setValue(screen).setLabel(SCREENS[screen].label).setEmoji(emoji(SCREENS[screen].icon))
			)
		);
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

export interface MorePanelState {
	canShuffle: boolean;
	autoplay: boolean;
	repeatMode: RepeatMode;
	/** 실시간 가사를 쓸 수 없는 봇이면 null이고, 버튼을 넣지 않아요. */
	liveLyrics: boolean | null;
}

const REPEAT_LABELS: Record<RepeatMode, string> = { off: '반복 꺼짐', queue: '전체 곡 반복', track: '한 곡 반복' };

/** 일반 패널의 더 보기 버튼이 여는, 나만 보이는 화면이에요. 한 줄은 휴대폰에서 넘치지 않는 만큼만 넣어요. */
export function morePanel({ canShuffle, autoplay, repeatMode, liveLyrics }: MorePanelState): ContainerBuilder {
	const button = (choice: PlayerScreen | 'shuffle' | 'repeat' | 'autoplay' | 'liveLyrics', label: string, icon: string) =>
		new ButtonBuilder().setCustomId(controllerId.encode('morePick', { choice })).setLabel(label).setEmoji(icon).setStyle(ButtonStyle.Secondary);
	const open = (screen: PlayerScreen) => button(screen, SCREENS[screen].label, emoji(SCREENS[screen].icon));
	const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);

	const container = createContainer()
		.addTextDisplayComponents((text) => text.setContent(`### ${emoji('tools')} 더 보기`))
		.addActionRowComponents(
			row(open('lyrics'), open('save'), open('recommend')),
			row(open('playlist'), open('filter'), open('volume')),
			row(open('recent'), open('seek'), button('shuffle', '섞기', emoji('shuffle')).setDisabled(!canShuffle))
		);
	addSeparator(container);
	container.addActionRowComponents(
		row(
			button('repeat', REPEAT_LABELS[repeatMode], repeatEmoji(repeatMode)),
			button('autoplay', autoplay ? '자동재생 켜짐' : '자동재생 꺼짐', autoplayEmoji(autoplay))
		)
	);
	if (liveLyrics !== null) {
		container.addActionRowComponents(row(button('liveLyrics', liveLyrics ? '실시간 가사 켜짐' : '실시간 가사 꺼짐', emoji('music_notes'))));
	}
	return container;
}

const inputRow = (input: TextInputBuilder) => new ActionRowBuilder<ModalActionRowComponentBuilder>().addComponents(input);

export function seekModal(): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(controllerId.encode('seekForm'))
		.setTitle('시간 이동')
		.addComponents(
			inputRow(
				new TextInputBuilder()
					.setCustomId(controllerId.encode('seekTime'))
					.setLabel('어디로 옮길까요?')
					.setPlaceholder('예: 1:30, 90, 0:45')
					.setStyle(TextInputStyle.Short)
					.setMaxLength(10)
			)
		);
}

export function queuePageModal({ page, pages }: { page: number; pages: number }): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(controllerId.encode('queuePageForm'))
		.setTitle('대기열 쪽 이동')
		.addComponents(
			inputRow(
				new TextInputBuilder()
					.setCustomId(controllerId.encode('queuePageNumber'))
					.setLabel(`몇 쪽을 볼까요? (1~${pages})`)
					.setPlaceholder(`지금 ${page}쪽`)
					.setStyle(TextInputStyle.Short)
					.setMaxLength(4)
			)
		);
}

export interface VolumeLevels {
	music: number;
	tts: number;
	duck: number;
}

export function volumeModal(levels: VolumeLevels): ModalBuilder {
	const field = (id: 'volumeMusic' | 'volumeTts' | 'volumeDuck', label: string, value: number) =>
		inputRow(
			new TextInputBuilder()
				.setCustomId(controllerId.encode(id))
				.setLabel(label)
				.setStyle(TextInputStyle.Short)
				.setMaxLength(3)
				.setValue(String(value))
		);
	return new ModalBuilder()
		.setCustomId(controllerId.encode('volumeForm'))
		.setTitle('볼륨')
		.addComponents(
			field('volumeMusic', '노래 (0~150)', levels.music),
			field('volumeTts', '읽어주는 목소리 (0~150)', levels.tts),
			field('volumeDuck', '읽어주는 동안의 노래 크기 (0~100)', levels.duck)
		);
}

export function lyricsSearchModal(): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(controllerId.encode('lyricsForm'))
		.setTitle('가사 찾기')
		.addComponents(
			inputRow(
				new TextInputBuilder()
					.setCustomId(controllerId.encode('lyricsQuery'))
					.setLabel('곡 제목')
					.setPlaceholder('예: 밤편지 아이유')
					.setStyle(TextInputStyle.Short)
					.setMaxLength(100)
			)
		);
}
