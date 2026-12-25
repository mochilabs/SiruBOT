import { emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ModalBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ModalActionRowComponentBuilder
} from 'discord.js';
import type { RepeatMode } from 'lavalink-client';
import { controllerId } from '../customIds.ts';

/** inline은 고정 패널에서 버튼으로 나와 있는 일이에요. 버튼이 한 줄뿐인 일반 패널에서만 메뉴에 넣어요. */
const PLAYER_MENU = [
	{ value: 'lyrics', label: '가사', icon: 'mic' },
	{ value: 'favorite', label: '즐겨찾기에 담기', icon: 'heart', inline: true },
	{ value: 'save', label: '플레이리스트에 담기', icon: 'inbox_tray' },
	{ value: 'shuffle', label: '대기열 섞기', icon: 'shuffle', inline: true },
	{ value: 'autoplay', label: '추천 곡 자동재생 켜기', icon: 'autoplay', inline: true },
	{ value: 'repeat:queue', label: '전체 곡 반복', icon: 'repeat', inline: true },
	{ value: 'repeat:track', label: '한 곡 반복', icon: 'repeat_one', inline: true },
	{ value: 'repeat:off', label: '반복 끄기', icon: 'repeat_off', inline: true },
	{ value: 'recommend', label: '추천 곡', icon: 'sparkle' },
	{ value: 'recent', label: '최근 들은 곡', icon: 'clock' },
	{ value: 'filter', label: '음색과 필터', icon: 'spectrum' },
	{ value: 'volume', label: '볼륨 직접 쓰기', icon: 'volume_up' },
	{ value: 'seek', label: '시간 이동', icon: 'arrow_forward' }
] as const satisfies readonly { value: string; label: string; icon: AppEmojiFallbackKey; inline?: boolean }[];

export type PlayerMenuChoice = (typeof PLAYER_MENU)[number]['value'];

export const isPlayerMenuChoice = (value: string | undefined): value is PlayerMenuChoice => PLAYER_MENU.some((item) => item.value === value);

export interface PlayerMenuState {
	pinned: boolean;
	canShuffle: boolean;
	autoplay: boolean;
	repeatMode: RepeatMode;
}

export function playerMenuRow({ pinned, canShuffle, autoplay, repeatMode }: PlayerMenuState): ActionRowBuilder<StringSelectMenuBuilder> {
	const useless = new Set<PlayerMenuChoice>([`repeat:${repeatMode}`, ...(canShuffle ? [] : ['shuffle' as const])]);
	const items = PLAYER_MENU.filter((item) => !('inline' in item) || (!pinned && !useless.has(item.value)));
	const labelOf = (item: (typeof PLAYER_MENU)[number]) => (item.value === 'autoplay' && autoplay ? '추천 곡 자동재생 끄기' : item.label);
	const menu = new StringSelectMenuBuilder()
		.setCustomId(controllerId.encode('more'))
		.setPlaceholder('더 보기')
		.addOptions(items.map((item) => new StringSelectMenuOptionBuilder().setValue(item.value).setLabel(labelOf(item)).setEmoji(emoji(item.icon))));
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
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
			field('volumeTts', '낭독 목소리 (0~150)', levels.tts),
			field('volumeDuck', '낭독하는 동안의 노래 크기 (0~100)', levels.duck)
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
