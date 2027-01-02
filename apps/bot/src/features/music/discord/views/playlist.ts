import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ModalSubmitInteraction,
	type OverflowMenuBuilder
} from 'discord.js';
import { addSeparator, createContainer, emoji, formatTime } from '@sirubot/utils';
import { splitNames } from '@sirubot/utils/trackNames';
import { PLAYLIST_IMPORT_LINK_MAX_LENGTH, playlistImportNotes, type PlaylistImportResult } from '@sirubot/utils/playlistImport';
import { libraryId } from '../customIds.ts';
import { FAVORITES_PLAYLIST_NAME, type PlaylistService } from '../../application/playlistService.ts';
import { commandCode } from '../../../../lib/commandMention.ts';
import { escapeText } from '../../../../lib/escapeText.ts';
import { overflowMenu, type MenuItem } from '../../../../lib/overflowMenu.ts';
import { listRow } from '../../../../lib/listRow.ts';
import { fitName, fitWidth, lineNumber, truncateText } from '../../../../lib/text.ts';
import { formatDayHourMinute } from '../../../../lib/uptime.ts';

type Playlist = Awaited<ReturnType<PlaylistService['getUserPlaylists']>>[number];
type Detail = Awaited<ReturnType<PlaylistService['getPlaylistTracks']>>;
const LIST_PAGE_SIZE = 5;
const TRACK_PAGE_SIZE = 5;
const NAME_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 200;

export type LibraryState =
	| { kind: 'list'; page: number }
	| { kind: 'tracks'; playlistId: string; page: number }
	| { kind: 'removePick'; playlistId: string; page: number }
	| { kind: 'remove'; playlistId: string; page: number; entryId: string }
	| { kind: 'delete'; playlistId: string; page: number };

/** 목록 한 줄에 보여줄 길이와 앞쪽 곡 이름이에요. */
export interface PlaylistSummary {
	durationMs: number;
	firstTitles: string[];
}

export interface LibraryExtras {
	feedback?: string;
	/** 플레이리스트 ID마다 대표 그림 주소예요. */
	covers?: ReadonlyMap<string, string>;
	summaries?: ReadonlyMap<string, PlaylistSummary>;
}

type SavedTrack = Pick<Detail['tracks'][number]['track'], 'title' | 'artist' | 'source' | 'duration'>;

/** 영상 제목에서 곡 이름과 가수만 꺼내요. */
export function savedTrackNames({ title, artist, source, duration }: SavedTrack): { title: string; artist: string } {
	const names = splitNames({ title, author: artist, sourceName: source, duration });
	return { title: names.title, artist: names.artist ?? artist };
}

export const libraryListPage = (page: number, playlists: Playlist[]): Playlist[] =>
	playlists.slice(page * LIST_PAGE_SIZE, (page + 1) * LIST_PAGE_SIZE);

export const libraryPageCount = (state: LibraryState, itemCount: number): number =>
	Math.max(1, Math.ceil(itemCount / (state.kind === 'list' ? LIST_PAGE_SIZE : TRACK_PAGE_SIZE)));

const label = (text: string, limit = 80) => escapeText(truncateText(text, limit));
/** 대표 그림 옆에서도 한 줄에 들어가는 폭이에요. */
const TITLE_WIDTH = 42;
const ARTIST_WIDTH = 36;

/** 즐겨찾기의 설명은 누구나 같은 안내 문구라 보여주지 않아요. */
const descriptionOf = (playlist: { name: string; description: string | null }) =>
	playlist.name === FAVORITES_PLAYLIST_NAME ? null : playlist.description?.trim() || null;

const sizeText = (count: number, durationMs = 0) => `${count}곡${durationMs >= 60_000 ? `, ${formatDayHourMinute(durationMs / 1000)}` : ''}`;
const lengthText = (durationMs: number) => (durationMs > 0 ? formatTime(durationMs / 1000) : null);
type ButtonAction = 'prev' | 'next' | 'create' | 'add' | 'import' | 'home' | 'delete' | 'cancel' | 'confirm' | 'play' | 'removePick';

export function playlistLibraryView(
	id: string,
	state: LibraryState,
	playlists: Playlist[],
	detail: Detail | null,
	{ feedback = '', covers, summaries }: LibraryExtras = {}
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
	/** 대표 그림이 있으면 글 오른쪽에 붙여요. */
	const addWithCover = (playlist: { id: string; name: string }, ...contents: string[]) => {
		const cover = covers?.get(playlist.id);
		const texts = contents.map((content) => new TextDisplayBuilder().setContent(content));
		if (!cover) return view.addTextDisplayComponents(texts);
		return view.addSectionComponents((section) =>
			section
				.addTextDisplayComponents(texts)
				.setThumbnailAccessory((thumbnail) => thumbnail.setURL(cover).setDescription(`${truncateText(playlist.name, 80)} 대표 그림`))
		);
	};
	const pager = (page: number, pages: number, actions: ButtonBuilder[], menu?: OverflowMenuBuilder) =>
		listRow({
			page: page + 1,
			pages,
			turnId: (_page, direction) => libraryId.encode(direction, { sessionId: id }),
			jumpId: libraryId.encode('page', { sessionId: id }),
			actions,
			menu
		});

	const item = (action: ButtonAction, text: string, icon: string, options: Partial<MenuItem> = {}): MenuItem => ({
		label: text,
		icon,
		to: { customId: libraryId.encode(action, { sessionId: id }) },
		...options
	});

	if (state.kind === 'list') {
		const pages = libraryPageCount(state, playlists.length);
		const page = Math.min(state.page, pages - 1);
		const shown = libraryListPage(page, playlists);
		view.addTextDisplayComponents((text) =>
			text.setContent(
				`### ${emoji('folder')} 내 음악 보관함\n${shown.length ? `-# 플레이리스트 ${playlists.length}개` : '아직 플레이리스트가 없어요. 새로 만들어 보세요.'}`
			)
		);
		addSeparator(view);
		for (const entry of shown) {
			const summary = summaries?.get(entry.id);
			const about = descriptionOf(entry) ?? summary?.firstTitles.join(', ');
			addWithCover(
				entry,
				[
					`**${label(entry.name)}**`,
					`-# ${entry._count.tracks ? sizeText(entry._count.tracks, summary?.durationMs) : '아직 곡이 없어요'}`,
					about ? `-# ${label(about, 70)}` : null
				]
					.filter(Boolean)
					.join('\n')
			);
		}
		if (shown.length) addSeparator(view);
		view.addActionRowComponents(
			pager(
				page,
				pages,
				[button('create', '새 플레이리스트', ButtonStyle.Primary).setEmoji(emoji('folder'))],
				overflowMenu({ items: [item('import', '링크로 가져오기', emoji('link'))] })
			)
		);
		if (shown.length) {
			view.addActionRowComponents(
				select(
					'open',
					'플레이리스트를 골라요',
					shown.map((entry) => ({
						label: truncateText(entry.name, 100),
						description: sizeText(entry._count.tracks, summaries?.get(entry.id)?.durationMs),
						value: entry.id
					}))
				)
			);
		}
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
	const totalMs = tracks.reduce((sum, { track }) => sum + Math.max(0, track.duration || 0), 0);
	const description = descriptionOf(playlist);
	const named = shown.map((entry) => ({ id: entry.id, ...savedTrackNames(entry.track), length: lengthText(entry.track.duration) }));
	addWithCover(
		playlist,
		[
			removing ? `### ${emoji('trash')} ${label(playlist.name)}에서 뺄 곡을 골라요` : `### ${label(playlist.name)}`,
			`-# ${tracks.length ? sizeText(tracks.length, totalMs) : '아직 곡이 없어요'}`,
			description ? label(description, 160) : null
		]
			.filter(Boolean)
			.join('\n'),
		named
			.map(
				({ title, artist, length }, index) =>
					`${lineNumber(start + index + 1)} **${escapeText(fitWidth(title, TITLE_WIDTH))}**\n-# ${[escapeText(fitName(artist, ARTIST_WIDTH)), length].filter(Boolean).join(', ')}`
			)
			.join('\n') || '곡 추가 버튼으로 첫 곡을 담아 보세요.'
	);
	if (removing) view.addActionRowComponents(pager(page, pages, [button('cancel', '돌아가기')]));
	else {
		const add = button('add', '곡 추가').setEmoji(emoji('inbox_tray'));
		const play = button('play', '전체 재생', ButtonStyle.Primary).setEmoji(emoji('play'));
		const manage = [
			item('import', '링크로 가져오기', emoji('link')),
			item('removePick', '곡 빼기', emoji('trash'), { disabled: !tracks.length })
		];
		if (tracks.length) manage.unshift(item('add', '곡 추가', emoji('inbox_tray')));
		const remove = playlist.name === FAVORITES_PLAYLIST_NAME ? [] : [item('delete', '목록 지우기', emoji('trash'), { danger: true })];
		view.addActionRowComponents(pager(page, pages, [tracks.length ? play : add], overflowMenu({ items: manage }, { items: remove })));
	}
	if (named.length) {
		view.addActionRowComponents(
			select(
				removing ? 'remove' : 'playTrack',
				removing ? '뺄 곡을 골라요' : '한 곡만 골라서 재생해요',
				named.map(({ id: value, title, artist, length }) => ({
					label: truncateText(title, 100),
					description: truncateText([artist, length].filter(Boolean).join(', '), 100) || '가수 정보 없음',
					value
				}))
			)
		);
	}
	if (removing) return view;
	return view.addActionRowComponents(buttons(button('home', '보관함으로')));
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
