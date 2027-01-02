import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ModalSubmitInteraction
} from 'discord.js';
import { createContainer, emoji } from '@sirubot/utils';
import { PLAYLIST_IMPORT_LINK_MAX_LENGTH, playlistImportNotes, type PlaylistImportResult } from '@sirubot/utils/playlistImport';
import { libraryId } from '../customIds.ts';
import { FAVORITES_PLAYLIST_NAME, type PlaylistService } from '../../application/playlistService.ts';
import { commandCode } from '../../../../lib/commandMention.ts';
import { escapeText } from '../../../../lib/escapeText.ts';
import { lineNumber, truncateText } from '../../../../lib/text.ts';

type Playlist = Awaited<ReturnType<PlaylistService['getUserPlaylists']>>[number];
type Detail = Awaited<ReturnType<PlaylistService['getPlaylistTracks']>>;
const LIST_PAGE_SIZE = 10;
const TRACK_PAGE_SIZE = 5;
const NAME_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 200;

export type LibraryState =
	| { kind: 'list'; page: number }
	| { kind: 'tracks'; playlistId: string; page: number }
	| { kind: 'removePick'; playlistId: string; page: number }
	| { kind: 'remove'; playlistId: string; page: number; entryId: string }
	| { kind: 'delete'; playlistId: string; page: number };

export const libraryPageCount = (state: LibraryState, itemCount: number): number =>
	Math.max(1, Math.ceil(itemCount / (state.kind === 'list' ? LIST_PAGE_SIZE : TRACK_PAGE_SIZE)));

const label = (text: string, limit = 80) => escapeText(truncateText(text, limit));
type ButtonAction = 'prev' | 'next' | 'create' | 'add' | 'import' | 'home' | 'delete' | 'cancel' | 'confirm' | 'play' | 'removePick';

export function playlistLibraryView(
	id: string,
	state: LibraryState,
	playlists: Playlist[],
	detail: Detail | null,
	feedback = '',
	coverName: string | null = null
) {
	const view = createContainer();
	if (feedback) view.addTextDisplayComponents((text) => text.setContent(feedback.slice(0, 700)));

	const button = (action: ButtonAction, text: string, style = ButtonStyle.Secondary) =>
		new ButtonBuilder()
			.setCustomId(libraryId.encode(action, { sessionId: id }))
			.setLabel(text)
			.setStyle(style);
	const select = (
		action: 'open' | 'playTrack' | 'remove',
		placeholder: string,
		options: { label: string; description?: string; value: string }[]
	) =>
		new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId(libraryId.encode(action, { sessionId: id }))
				.setPlaceholder(placeholder)
				.addOptions(options)
		);
	const buttons = (...items: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(items);
	const addPager = (page: number, pages: number) => {
		if (pages <= 1) return;
		const arrow = (action: 'prev' | 'next', icon: string) =>
			new ButtonBuilder()
				.setCustomId(libraryId.encode(action, { sessionId: id }))
				.setEmoji(icon)
				.setStyle(ButtonStyle.Secondary);
		view.addActionRowComponents(
			buttons(arrow('prev', emoji('page_prev')).setDisabled(page === 0), arrow('next', emoji('page_next')).setDisabled(page + 1 >= pages))
		);
	};

	if (state.kind === 'list') {
		const pages = libraryPageCount(state, playlists.length);
		const page = Math.min(state.page, pages - 1);
		const shown = playlists.slice(page * LIST_PAGE_SIZE, (page + 1) * LIST_PAGE_SIZE);
		const lines = shown.length
			? [
					`플레이리스트 ${playlists.length}개${pages > 1 ? `, ${page + 1}/${pages}쪽` : ''}`,
					...shown.map((item) => `**${label(item.name)}**, ${item._count.tracks}곡`)
				]
			: ['아직 플레이리스트가 없어요. 새로 만들어 보세요.'];
		view.addTextDisplayComponents((text) => text.setContent([`### ${emoji('folder')} 내 음악 보관함`, ...lines].join('\n')));
		if (shown.length) {
			view.addActionRowComponents(
				select(
					'open',
					'플레이리스트를 골라요',
					shown.map((item) => ({ label: truncateText(`${item.name} (${item._count.tracks}곡)`, 100), value: item.id }))
				)
			);
		}
		view.addActionRowComponents(
			buttons(button('create', '새 플레이리스트').setEmoji(emoji('folder')), button('import', '링크로 가져오기').setEmoji(emoji('link')))
		);
		addPager(page, pages);
		return view;
	}

	if (!detail)
		return view.addTextDisplayComponents((text) =>
			text.setContent(`목록을 찾을 수 없어요. ${commandCode('playlist', '으로/로')} 다시 열어 주세요.`)
		);
	const { playlist, tracks } = detail;
	if (state.kind === 'delete' || state.kind === 'remove') {
		const selected = state.kind === 'remove' ? tracks.find((entry) => entry.id === state.entryId) : null;
		view.addTextDisplayComponents((text) =>
			text.setContent(
				state.kind === 'delete'
					? `### 플레이리스트를 지울까요?\n**${label(playlist.name)}**에 담긴 ${tracks.length}곡의 목록을 지워요. 되돌릴 수 없어요.`
					: `### 이 곡을 목록에서 뺄까요?\n**${selected ? label(selected.track.title) : '이미 빠진 곡'}**\n지금 재생과 대기열은 바뀌지 않아요.`
			)
		);
		return view.addActionRowComponents(
			buttons(
				button('confirm', state.kind === 'delete' ? '지우기' : '빼기', ButtonStyle.Danger).setDisabled(state.kind === 'remove' && !selected),
				button('cancel', '취소')
			)
		);
	}

	const pages = libraryPageCount(state, tracks.length);
	const page = Math.min(state.page, pages - 1);
	const start = page * TRACK_PAGE_SIZE;
	const shown = tracks.slice(start, start + TRACK_PAGE_SIZE);
	const removing = state.kind === 'removePick';
	const lines = [
		removing ? `### ${emoji('trash')} ${label(playlist.name)}에서 뺄 곡을 골라요` : `### ${emoji('music_note')} ${label(playlist.name)}`,
		playlist.description ? label(playlist.description, 160) : null,
		`${tracks.length}곡${pages > 1 ? `, ${page + 1}/${pages}쪽` : ''}`,
		...shown.map((entry, index) => `${lineNumber(start + index + 1)} ${label(entry.track.title)}, ${label(entry.track.artist, 60)}`),
		shown.length ? null : '아직 곡이 없어요. 아래 곡 추가 버튼으로 채워 보세요.'
	];
	const content = lines.filter(Boolean).join('\n');
	if (coverName) {
		view.addSectionComponents((section) =>
			section
				.addTextDisplayComponents((text) => text.setContent(content))
				.setThumbnailAccessory((cover) =>
					cover.setURL(`attachment://${coverName}`).setDescription(`${truncateText(playlist.name, 80)} 대표 그림`)
				)
		);
	} else view.addTextDisplayComponents((text) => text.setContent(content));
	if (shown.length) {
		view.addActionRowComponents(
			select(
				removing ? 'remove' : 'playTrack',
				removing ? '뺄 곡을 골라요' : '곡을 고르면 재생해요',
				shown.map((entry) => ({
					label: truncateText(entry.track.title, 100),
					description: truncateText(entry.track.artist, 100) || '아티스트 정보 없음',
					value: entry.id
				}))
			)
		);
	}
	if (removing) {
		view.addActionRowComponents(buttons(button('cancel', '돌아가기')));
		addPager(page, pages);
		return view;
	}
	const actions = [
		button('play', '대기열에 추가', ButtonStyle.Primary).setEmoji(emoji('play')).setDisabled(!tracks.length),
		button('add', '곡 추가').setEmoji(emoji('inbox_tray')),
		button('import', '링크로 가져오기').setEmoji(emoji('link')),
		button('home', '보관함으로')
	];
	view.addActionRowComponents(buttons(...actions));
	const cleanup = [button('removePick', '곡 빼기').setEmoji(emoji('trash')).setDisabled(!tracks.length)];
	if (playlist.name !== FAVORITES_PLAYLIST_NAME) cleanup.push(button('delete', '목록 지우기', ButtonStyle.Danger));
	view.addActionRowComponents(buttons(...cleanup));
	addPager(page, pages);
	return view;
}

const inputRow = (input: TextInputBuilder) => new ActionRowBuilder<TextInputBuilder>().addComponents(input);

export function playlistCreateModal(formId: string): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('새 플레이리스트')
		.addComponents(
			inputRow(
				new TextInputBuilder()
					.setCustomId(libraryId.encode('formValue'))
					.setLabel('플레이리스트 이름')
					.setStyle(TextInputStyle.Short)
					.setMaxLength(NAME_MAX_LENGTH)
			),
			inputRow(
				new TextInputBuilder()
					.setCustomId(libraryId.encode('formDescription'))
					.setLabel('설명 (비워도 돼요)')
					.setStyle(TextInputStyle.Short)
					.setRequired(false)
					.setMaxLength(DESCRIPTION_MAX_LENGTH)
			)
		);
}

export function playlistCreateInput(submission: ModalSubmitInteraction): { name: string; description: string | undefined } {
	const read = (id: 'formValue' | 'formDescription') => submission.fields.getTextInputValue(libraryId.encode(id)).trim();
	return { name: read('formValue'), description: read('formDescription') || undefined };
}

export function playlistAddModal(formId: string): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('곡 추가')
		.addComponents(
			inputRow(
				new TextInputBuilder()
					.setCustomId(libraryId.encode('formValue'))
					.setLabel('곡 제목 또는 주소')
					.setPlaceholder('비워 두면 지금 나오는 곡을 담아요')
					.setStyle(TextInputStyle.Short)
					.setRequired(false)
					.setMaxLength(500)
			)
		);
}

export function playlistImportModal(formId: string, toExisting: boolean): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle(toExisting ? '이 플레이리스트로 가져오기' : '새 플레이리스트로 가져오기')
		.addComponents(
			inputRow(
				new TextInputBuilder()
					.setCustomId(libraryId.encode('formValue'))
					.setLabel('YouTube나 Spotify 플레이리스트 주소')
					.setPlaceholder('공개된 목록의 공유 링크를 붙여 넣어 주세요')
					.setStyle(TextInputStyle.Short)
					.setMaxLength(PLAYLIST_IMPORT_LINK_MAX_LENGTH)
			)
		);
}

export function playlistImportFeedback(result: PlaylistImportResult): string {
	const name = `**${label(result.playlistName)}**`;
	const count = `${result.added.toLocaleString('ko-KR')}곡`;
	const headline = result.created
		? `${name} 플레이리스트를 만들고 ${count}을 담았어요.`
		: result.added
			? `${count}을 담았어요.`
			: '새로 담은 곡이 없어요.';
	return [`${emoji(result.added ? 'success' : 'info')} ${headline}`, ...playlistImportNotes(result)].join('\n');
}
