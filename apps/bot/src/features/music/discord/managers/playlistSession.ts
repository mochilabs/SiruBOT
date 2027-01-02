import { randomUUID } from 'node:crypto';
import { emoji } from '@sirubot/utils';
import { container, UserError } from '@sapphire/framework';
import {
	AttachmentBuilder,
	MessageFlags,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type MessageComponentInteraction,
	type ModalBuilder,
	type RepliableInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError, stripCustomEmoji } from '../../../../lib/appError.ts';
import { createComponentSession, type ComponentSession } from '../../../../lib/componentSession.ts';
import { expiredScreen } from '../../../../lib/expiredScreen.ts';
import { pageModal, parsePage } from '../../../../lib/pageJump.ts';
import { notice } from '../../../../lib/notice.ts';
import { assertSafeMusicUrlTargets } from '../../application/queryGuard.ts';
import { libraryId } from '../customIds.ts';
import {
	libraryListPage,
	libraryPageCount,
	playlistAddModal,
	playlistCreateInput,
	playlistCreateModal,
	playlistImportFeedback,
	playlistImportModal,
	playlistLibraryView,
	savedTrackNames,
	type LibraryState,
	type PlaylistSummary
} from '../views/playlist.ts';
import { PLAYLIST_COVER_SCAN, playlistCovers } from '@sirubot/utils/playlistCover';
import { FAVORITES_PLAYLIST_NAME } from '../../application/playlistService.ts';
import { savedPlaylistQuery } from '../utils/autocomplete.ts';
import { playlistErrorMessage } from '../utils/playlistError.ts';
import { requestPlay } from '../utils/playRequest.ts';
import { truncateText } from '../../../../lib/text.ts';
import { josa } from '../../../../lib/josa.ts';

const PREVIEW_TITLES = 3;

type LibraryPress = ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'>;
const isPress = (component: MessageComponentInteraction<'cached'>): component is LibraryPress => component.isButton() || component.isMenuActionItem();

async function addPlaylistQuery(userId: string, name: string, query: string): Promise<string> {
	await assertSafeMusicUrlTargets(query);
	const node = container.audio.nodeManager.leastUsedNodes('players')[0];
	if (!node) {
		throw new UserError({
			identifier: 'playlist_search_unavailable',
			message: `${emoji('error')} 지금 음악을 검색할 수 없어요. 잠시 후 다시 추가해 주세요.`,
			context: { ephemeral: true }
		});
	}
	const result = await node.search({ query, source: 'ytsearch' }, { id: userId });
	const track = result.tracks[0];
	if (!track) {
		throw new UserError({
			identifier: 'playlist_search_empty',
			message: `${emoji('error')} 곡을 찾지 못했어요. 제목이나 주소를 확인해 주세요.`,
			context: { ephemeral: true }
		});
	}
	await container.playlistService.addTrack(userId, name, track);
	return `**${track.info.title.slice(0, 100)}**${josa(track.info.title.slice(0, 100), '을/를')} 추가했어요.`;
}

async function addCurrentTrack(guildId: string, userId: string, name: string): Promise<string> {
	const current = container.audio.getPlayer(guildId)?.queue.current;
	if (!current) throw new AppError('not_found', '지금 나오는 곡이 없어요. 곡 제목이나 주소를 입력해 주세요.');
	await container.playlistService.addTrack(userId, name, current);
	const title = truncateText(current.info.title, 100);
	return `**${title}**${josa(title, '을/를')} 추가했어요.`;
}

/** `deferReply`나 `deferUpdate`를 마친 상호작용의 답장에 내 보관함을 열어요. */
export async function openPlaylistPanel(interaction: RepliableInteraction<'cached'>) {
	await container.playlistService.getOrCreateFavoritesPlaylist(interaction.user.id);
	let playlists: Awaited<ReturnType<typeof container.playlistService.getUserPlaylists>> = [];
	let state: LibraryState = { kind: 'list', page: 0 };

	const id = randomUUID();
	const decodeOwn = (customId: string) => {
		const decoded = libraryId.decode(customId);
		return decoded &&
			decoded.action !== 'form' &&
			decoded.action !== 'formValue' &&
			decoded.action !== 'formDescription' &&
			decoded.sessionId === id
			? decoded
			: null;
	};

	let busy = false;
	let shownTracks: Awaited<ReturnType<typeof container.playlistService.getPlaylistTracks>>['tracks'] = [];
	let shownPages = 1;

	async function render(feedback = '') {
		playlists = await container.playlistService.getUserPlaylists(interaction.user.id);
		let detail = null;
		if (state.kind !== 'list') {
			const selectedId = state.playlistId;
			const selected = playlists.find((playlist) => playlist.id === selectedId);
			if (selected) {
				detail = await container.playlistService.getPlaylistTracks(interaction.user.id, selected.name);
				if (detail.playlist.id !== selectedId) throw new AppError('conflict', '목록이 바뀌었어요. 다시 열어 주세요.');
			} else {
				state = { kind: 'list', page: 0 };
			}
		}
		shownTracks = detail?.tracks ?? [];
		const count = state.kind === 'list' ? playlists.length : (detail?.tracks.length ?? 0);
		shownPages = libraryPageCount(state, count);
		state.page = Math.min(state.page, shownPages - 1);
		const page = state.kind === 'list' ? await previewsOf(libraryListPage(state.page, playlists)) : null;
		const thumbnails = page?.thumbnails ?? new Map(detail ? [[detail.playlist.id, shownTracks.map(({ track }) => track.thumbnail)]] : []);
		const withCover = state.kind === 'list' || state.kind === 'tracks' || state.kind === 'removePick';
		const { covers, files } = await coversOf(withCover ? thumbnails : new Map());
		return { view: playlistLibraryView(id, state, playlists, detail, { feedback, covers, summaries: page?.summaries }), files };
	}

	async function previewsOf(shown: typeof playlists) {
		const summaries = new Map<string, PlaylistSummary>();
		const thumbnails = new Map<string, (string | null)[]>();
		const entries = shown.length > 0 ? await container.playlistService.getPlaylistPreviews(shown.map((playlist) => playlist.id)) : [];
		for (const { playlistId, track } of entries) {
			const summary = summaries.get(playlistId) ?? { durationMs: 0, firstTitles: [] };
			summary.durationMs += Math.max(0, track.duration || 0);
			if (summary.firstTitles.length < PREVIEW_TITLES) summary.firstTitles.push(savedTrackNames(track).title);
			summaries.set(playlistId, summary);
			thumbnails.set(playlistId, [...(thumbnails.get(playlistId) ?? []), track.thumbnail]);
		}
		return { summaries, thumbnails };
	}

	/** 쪽을 넘기거나 되돌아올 때 다시 그리지 않게 이 화면이 열려 있는 동안 기억해요. */
	const drawn = new Map<string, Promise<Buffer | null>>();
	function drawCover(urls: string[]): Promise<Buffer | null> {
		const key = urls.join('\n');
		const image = drawn.get(key) ?? container.dataApi.renderPlaylistCover(urls);
		drawn.set(key, image);
		return image;
	}

	async function coversOf(thumbnails: ReadonlyMap<string, readonly (string | null)[]>) {
		const covers = new Map<string, string>();
		const files: AttachmentBuilder[] = [];
		const images = await Promise.all(
			[...thumbnails].map(async ([playlistId, all]) => {
				const urls = playlistCovers(all.slice(0, PLAYLIST_COVER_SCAN));
				return { playlistId, url: urls[0], image: urls.length > 0 ? await drawCover(urls) : null };
			})
		);
		for (const { playlistId, url, image } of images) {
			if (image) {
				const name = `playlist-cover-${files.length}.png`;
				files.push(new AttachmentBuilder(image, { name }));
				covers.set(playlistId, `attachment://${name}`);
			} else if (url) covers.set(playlistId, url);
		}
		return { covers, files };
	}

	const show = async (feedback = '') => {
		const { view, files } = await render(feedback);
		return interaction.editReply({
			components: [view],
			attachments: [],
			files,
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] }
		});
	};
	const message = await show();

	async function askForm(button: LibraryPress, buildModal: (formId: string) => ModalBuilder) {
		const formId = libraryId.encode('form', { formId: randomUUID() });
		await button.showModal(buildModal(formId));
		const submitted = await button
			.awaitModalSubmit({ time: 120_000, filter: (submission) => submission.user.id === interaction.user.id && submission.customId === formId })
			.catch(() => null);
		await submitted?.deferUpdate();
		return submitted;
	}

	async function jumpPage(button: LibraryPress, session: ComponentSession) {
		const opened = state;
		const submitted = await askForm(button, (formId) =>
			pageModal({ formId, fieldId: libraryId.encode('formValue'), page: state.page + 1, pages: shownPages })
		);
		// 기다리는 사이 다른 목록으로 옮겼으면 그 화면을 바꾸지 않아요.
		if (!submitted || session.settled || busy || state !== opened) return;
		busy = true;
		try {
			state.page = parsePage(submitted.fields.getTextInputValue(libraryId.encode('formValue')), shownPages) - 1;
			await show();
		} catch (error) {
			await show(playlistErrorMessage(error, '쪽을 옮기지 못했어요. 잠시 후 다시 시도해 주세요.')).catch(() => undefined);
		} finally {
			busy = false;
		}
	}

	async function handleImport(button: LibraryPress, session: ComponentSession, playlistId?: string) {
		const submitted = await askForm(button, (formId) => playlistImportModal(formId, playlistId !== undefined));
		if (!submitted) return;
		let outcome: string;
		try {
			if (!session.settled) await show(`${emoji('hourglass')} 플레이리스트를 가져오고 있어요. 곡이 많으면 조금 걸려요.`).catch(() => null);
			const link = submitted.fields.getTextInputValue(libraryId.encode('formValue'));
			const result = await container.playlistImport.importLink({ userId: interaction.user.id, link, ...(playlistId ? { playlistId } : {}) });
			state = { kind: 'tracks', playlistId: result.playlistId, page: 0 };
			outcome = playlistImportFeedback(result);
		} catch (error) {
			const message = playlistErrorMessage(error, '플레이리스트를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.');
			outcome = `${emoji('error')} ${stripCustomEmoji(message)}`;
		}
		// The panel can close or disappear while a long import runs, so the outcome then goes out as its own message.
		const shown = !session.settled && (await show(outcome).catch(() => null));
		if (!shown) await submitted.followUp({ components: [notice(outcome)], flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] });
	}

	async function handleModal(button: LibraryPress, session: ComponentSession, create: boolean, playlistId?: string) {
		const submitted = await askForm(button, create ? playlistCreateModal : playlistAddModal);
		if (!submitted) return;
		try {
			if (session.settled) throw new AppError('conflict', '시간이 지나 보관함을 닫았어요. 다시 열고 저장해 주세요.');
			let feedback: string;
			if (create) {
				const { name, description } = playlistCreateInput(submitted);
				const playlist = await container.playlistService.createPlaylist(interaction.user.id, name, description);
				state = { kind: 'tracks', playlistId: playlist.id, page: 0 };
				feedback = '플레이리스트를 만들었어요. 곡 추가 버튼으로 첫 곡을 담아 보세요.';
			} else {
				const playlist = playlistId ? await container.playlistService.getPlaylistById(interaction.user.id, playlistId) : null;
				if (!playlist) throw new AppError('not_found', '플레이리스트가 지워졌어요. 목록을 다시 열어 주세요.');
				const query = submitted.fields.getTextInputValue(libraryId.encode('formValue')).trim();
				feedback = query
					? await addPlaylistQuery(interaction.user.id, playlist.name, query)
					: await addCurrentTrack(interaction.guildId, interaction.user.id, playlist.name);
			}
			await show(`${emoji('success')} ${feedback}`);
		} catch (error) {
			const message = playlistErrorMessage(error, '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
			if (session.settled) {
				await submitted.followUp({ components: [notice(message)], flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] });
			} else await show(`${emoji('error')} ${stripCustomEmoji(message)}`);
		}
	}

	async function play(component: LibraryPress | StringSelectMenuInteraction<'cached'>, query: string) {
		try {
			await requestPlay(component, { query });
		} catch (error) {
			if (component.deferred) await component.deleteReply().catch(() => null);
			throw error;
		}
	}

	const onCollect = async (component: MessageComponentInteraction, session: ComponentSession) => {
		if (!component.inCachedGuild()) return;
		if (busy || session.settled) {
			await component.reply({
				components: [notice(`${emoji('error')} 이전 요청을 처리 중이에요. 잠시 후 다시 선택해 주세요.`)],
				flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
			});
			return;
		}
		const action = decodeOwn(component.customId)?.action;
		// 입력창을 그냥 닫으면 알 수 없어서, 기다리는 동안 다른 버튼을 막지 않아요.
		if (action === 'page' && isPress(component)) {
			await jumpPage(component, session);
			return;
		}
		busy = true;
		try {
			if ((action === 'create' || action === 'add') && isPress(component)) {
				await handleModal(component, session, action === 'create', state.kind === 'list' ? undefined : state.playlistId);
				return;
			}
			if (action === 'import' && isPress(component)) {
				await handleImport(component, session, state.kind === 'list' ? undefined : state.playlistId);
				return;
			}
			if (action === 'play' && state.kind !== 'list') {
				await play(component as LibraryPress, savedPlaylistQuery(state.playlistId));
				return;
			}
			if (action === 'playTrack' && component.isStringSelectMenu()) {
				const track = shownTracks.find((entry) => entry.id === component.values[0])?.track;
				if (!track) throw new AppError('not_found', '이미 빠진 곡이에요. 목록을 다시 열어 주세요.');
				await play(component, track.url || `${track.title} ${track.artist}`);
				// 다시 그려야 메뉴에 고른 표시가 남지 않아 같은 곡도 또 고를 수 있어요.
				if (!session.settled) await show();
				return;
			}
			await component.deferUpdate();
			let feedback = '';
			if (action === 'home') state = { kind: 'list', page: 0 };
			else if (action === 'prev') state.page = Math.max(0, state.page - 1);
			else if (action === 'next') state.page++;
			else if (action === 'open' && component.isStringSelectMenu()) state = { kind: 'tracks', playlistId: component.values[0]!, page: 0 };
			else if (state.kind !== 'list') {
				const playlist = await container.playlistService.getPlaylistById(interaction.user.id, state.playlistId);
				if (!playlist) {
					state = { kind: 'list', page: 0 };
					feedback = `${emoji('info')} 이미 지운 목록이에요.`;
				} else if (action === 'removePick') {
					state = { kind: 'removePick', playlistId: playlist.id, page: state.page };
				} else if (action === 'remove' && component.isStringSelectMenu()) {
					state = { kind: 'remove', playlistId: playlist.id, page: state.page, entryId: component.values[0]! };
				} else if (action === 'delete' && playlist.name !== FAVORITES_PLAYLIST_NAME) {
					state = { kind: 'delete', playlistId: playlist.id, page: state.page };
				} else if (action === 'cancel') {
					state = { kind: 'tracks', playlistId: playlist.id, page: state.page };
				} else if (action === 'confirm' && state.kind === 'delete' && playlist.name !== FAVORITES_PLAYLIST_NAME) {
					const deleted = await container.playlistService.deleteById(interaction.user.id, playlist.id);
					state = { kind: 'list', page: 0 };
					feedback = deleted ? `${emoji('trash')} 플레이리스트를 지웠어요.` : `${emoji('info')} 이미 지운 목록이에요.`;
				} else if (action === 'confirm' && state.kind === 'remove') {
					const removed = await container.playlistService.removeEntryById(interaction.user.id, playlist.id, state.entryId);
					state = { kind: 'tracks', playlistId: playlist.id, page: state.page };
					feedback = removed ? `${emoji('trash')} 고른 곡을 목록에서 뺐어요.` : `${emoji('info')} 이미 빠진 곡이에요.`;
				}
			}
			if (!session.settled) await show(feedback);
		} catch (error) {
			const feedback = stripCustomEmoji(playlistErrorMessage(error, '처리하지 못했어요. 잠시 후 다시 시도해 주세요.'));
			if (!session.settled) await show(`${emoji('error')} ${feedback}`).catch(() => undefined);
		} finally {
			busy = false;
		}
	};

	createComponentSession(message, {
		owner: {
			userId: interaction.user.id,
			accept: (component) => decodeOwn(component.customId) !== null
		},
		time: 10 * 60_000,
		idle: 3 * 60_000,
		onCollect,
		logger: container.logger,
		onTimeout: async () => {
			await interaction
				.editReply({ components: [expiredScreen('library')], attachments: [], flags: [MessageFlags.IsComponentsV2] })
				.catch(() => undefined);
		}
	});
}
