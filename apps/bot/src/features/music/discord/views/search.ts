import { emoji, createContainer, formatTime } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ContainerBuilder,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
	escapeMarkdown
} from 'discord.js';
import { Track, UnresolvedTrack } from 'lavalink-client';
import { expiredScreen } from '../../../../lib/expiredScreen.ts';
import { lineNumber, truncateText } from '../../../../lib/text.ts';
import { searchId } from '../customIds.ts';

export const searchSelectCustomId = searchId.encode('select');
export const searchCancelCustomId = searchId.encode('cancel');

export const SONG_QUERY_FIELD = searchId.encode('query');
const SONG_QUERY_MAX_LENGTH = 500;

export function songSearchModal(formId = searchId.encode('form')): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('노래 찾기')
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId(SONG_QUERY_FIELD)
					.setLabel('곡 제목이나 링크')
					.setPlaceholder('예: 밤편지, https://…')
					.setStyle(TextInputStyle.Short)
					.setMaxLength(SONG_QUERY_MAX_LENGTH)
			)
		);
}

function trackDurationText(track: Track | UnresolvedTrack): string {
	return formatTime((track.info.duration ?? 0) / 1000);
}

export function trackListText(tracks: readonly (Track | UnresolvedTrack)[]): string {
	return tracks
		.map(
			(track, index) =>
				`${lineNumber(index + 1)} **${escapeMarkdown(truncateText(track.info.title ?? '(제목 없음)', 60))}**, ${escapeMarkdown(truncateText(track.info.author ?? '알 수 없음', 40))} (${trackDurationText(track)})`
		)
		.join('\n');
}

export function trackOptions(tracks: readonly (Track | UnresolvedTrack)[]) {
	return tracks.map((track, index) => ({
		label: truncateText(`${index + 1}. ${track.info.title ?? '(제목 없음)'}`, 100),
		value: String(index),
		description: truncateText(`${track.info.author ?? '알 수 없음'} (${trackDurationText(track)})`, 100)
	}));
}

export function searchResults(query: string, tracks: (Track | UnresolvedTrack)[]): ContainerBuilder {
	const container = createContainer().addTextDisplayComponents((text) =>
		text.setContent(
			`${emoji('mag')} **${escapeMarkdown(truncateText(query, 100))}** 검색 결과예요. 재생할 곡을 골라 주세요.\n${trackListText(tracks)}`
		)
	);
	const selectMenu = new StringSelectMenuBuilder()
		.setCustomId(searchSelectCustomId)
		.setPlaceholder('재생할 곡을 골라요')
		.addOptions(trackOptions(tracks));
	container.addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu));

	const cancelButton = new ButtonBuilder().setCustomId(searchCancelCustomId).setLabel('취소').setStyle(ButtonStyle.Secondary);
	container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(cancelButton));

	return container;
}

const searchAgainButton = (style: ButtonStyle.Primary | ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(searchId.encode('open')).setLabel('다시 찾기').setEmoji(emoji('mag')).setStyle(style);

export function noSearchResults(query: string): ContainerBuilder {
	return createContainer()
		.addTextDisplayComponents((text) =>
			text.setContent(
				`${emoji('mag')} **${escapeMarkdown(truncateText(query, 100))}** 검색 결과가 없어요. 제목을 짧게 쓰거나 링크를 붙여 넣어 보세요.`
			)
		)
		.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(searchAgainButton(ButtonStyle.Primary)));
}

export function searchTimeout(): ContainerBuilder {
	return expiredScreen(searchAgainButton(ButtonStyle.Secondary));
}

export function searchCancelled(): ContainerBuilder {
	return createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emoji('stop')} 검색을 취소했어요.`));
}
